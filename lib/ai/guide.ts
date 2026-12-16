import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { runAgent, type ToolDef } from "./llm";
import { buildContext, getSettings, usageRecorder } from "./pm";
import { EXPERTS, expertFor } from "@/lib/pathway";

export type Guide = {
  done_looks_like: string;
  steps: { title: string; detail: string }[];
  prepared: string;
  tips: string;
};

const TOOL: ToolDef = {
  name: "save_guide",
  description: "Save the step-by-step guide for this step.",
  input_schema: {
    type: "object",
    properties: {
      done_looks_like: { type: "string", description: "One or two plain sentences: what is true when this step is done." },
      steps: {
        type: "array",
        description: "Three to eight small numbered actions, in order.",
        items: {
          type: "object",
          properties: {
            title: { type: "string", description: "Short action, starting with a verb." },
            detail: { type: "string", description: "One to three sentences: exactly how, with names of tools, sites or documents, and Australian specifics. Markdown links allowed." },
          },
          required: ["title", "detail"],
          additionalProperties: false,
        },
      },
      prepared: { type: "string", description: "What the team has already prepared that helps (saved documents by exact title, Drive files, decisions), or an empty string." },
      tips: { type: "string", description: "One or two short tips or watch-outs, or an empty string." },
    },
    required: ["done_looks_like", "steps", "prepared", "tips"],
    additionalProperties: false,
  },
};

const PENDING_MS = 3 * 60_000;

/** Write a step's own guide once, with the step's expert on the specialist model, and keep it. */
export async function writeStepGuide(ventureId: string, stepId: string) {
  const admin = createAdminClient();
  const { data: s } = await admin
    .from("pathway_steps")
    .select("id,title,why,minutes,owner_label,owner_user_id,guide,guide_at,pathway_modules(title,summary,expert)")
    .eq("id", stepId)
    .eq("venture_id", ventureId)
    .maybeSingle();
  if (!s) return;
  const g = s.guide as (Guide & { pending?: boolean }) | null;
  if (g && !g.pending) return;
  if (g?.pending && s.guide_at && Date.now() - new Date(s.guide_at).getTime() < PENDING_MS) return;
  await admin.from("pathway_steps").update({ guide: { pending: true }, guide_at: new Date().toISOString() }).eq("id", stepId);

  try {
    const settings = await getSettings(admin);
    const mod = s.pathway_modules as unknown as { title: string; summary: string | null; expert: string | null } | null;
    const expert = EXPERTS[expertFor(s, mod?.expert ?? null)] ?? EXPERTS.pm;
    const forPerson = !!s.owner_user_id || !/expert|strategist|project manager|team/i.test(s.owner_label ?? "");
    const { context } = await buildContext(admin, ventureId);
    let guide: Guide | null = null;
    await runAgent({
      modelId: settings.model_specialist,
      system: `You are the ${expert.name} in Parterre Ventures, an Australian venture studio whose AI team does as much of the work as it can. Write a clear, warm, step-by-step guide for one step of this venture's pathway, for ${forPerson ? `${s.owner_label || "a founder"}, who may never have done this before` : "the AI team to follow, readable by the founder"}. Be concrete and practical: name the actual sites, tools and documents, Australian rules and costs (marked as estimates). Where the team has already prepared something, point to it by its exact title. Anything that spends money, contacts someone outside or goes public is the founder's call: say so at that point. Call save_guide once.`,
      context,
      turns: [
        {
          role: "user",
          text: `Part: ${mod?.title ?? ""}${mod?.summary ? ` (${mod.summary})` : ""}\nStep: ${s.title}\nWhy it matters: ${s.why ?? ""}\nWho does it: ${s.owner_label ?? "the team"}\nRough time: ${s.minutes ?? "unknown"} minutes`,
        },
      ],
      tools: [TOOL],
      execute: async (_name, input) => {
        const r = input as unknown as Guide;
        guide = {
          done_looks_like: String(r.done_looks_like ?? "").slice(0, 600),
          steps: (Array.isArray(r.steps) ? r.steps : []).slice(0, 10).map((x) => ({ title: String(x.title ?? "").slice(0, 160), detail: String(x.detail ?? "").slice(0, 1200) })),
          prepared: String(r.prepared ?? "").slice(0, 1200),
          tips: String(r.tips ?? "").slice(0, 800),
        };
        return "Saved.";
      },
      effort: "low",
      maxSteps: 2,
      onUsage: usageRecorder(admin, ventureId, "step-guide"),
    });
    if (!guide || !(guide as Guide).steps.length) throw new Error("No guide came back");
    await admin.from("pathway_steps").update({ guide, guide_at: new Date().toISOString(), guide_checked: [] }).eq("id", stepId);
  } catch (e) {
    console.error("Step guide failed", stepId, (e as Error).message);
    await admin.from("pathway_steps").update({ guide: null, guide_at: null }).eq("id", stepId);
  }
}
