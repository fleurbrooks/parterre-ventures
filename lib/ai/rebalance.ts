import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { runAgent, type ToolDef } from "./llm";
import { getSettings, usageRecorder } from "./pm";
import { EXPERTS } from "@/lib/pathway";

const TEAM = Object.values(EXPERTS).map((e) => e.name);

const TOOL: ToolDef = {
  name: "set_owners",
  description: "Save who does each open step.",
  input_schema: {
    type: "object",
    properties: {
      steps: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            owner_label: { type: "string", description: `One of the AI team (${TEAM.join(", ")}) or the person's first name exactly as it was.` },
            title: { type: "string", description: "The step's title, reworded only when a person keeps a short final step, such as 'Approve and send the enquiry the team drafted'." },
          },
          required: ["id", "owner_label", "title"],
          additionalProperties: false,
        },
      },
    },
    required: ["steps"],
    additionalProperties: false,
  },
};

/**
 * Hand every open pathway step the AI team can do to the team, with the quick (cheapest) model.
 * People keep only what truly needs them. Returns how many steps moved to the team.
 */
export async function rebalanceSteps(ventureId: string) {
  const admin = createAdminClient();
  const settings = await getSettings(admin);
  const [{ data: mods }, { data: steps }] = await Promise.all([
    admin.from("pathway_modules").select("id,title,expert").eq("venture_id", ventureId).order("position"),
    admin.from("pathway_steps").select("id,module_id,title,why,owner_label").eq("venture_id", ventureId).eq("done", false).order("position"),
  ]);
  if (!steps?.length) return 0;
  const ids = new Set(steps.map((s) => s.id));
  const before = new Map(steps.map((s) => [s.id, s]));
  const text = (mods ?? [])
    .map((m) =>
      [`Part: ${m.title} (led by ${(EXPERTS[m.expert ?? "pm"] ?? EXPERTS.pm).name})`, ...steps.filter((s) => s.module_id === m.id).map((s) => `- id=${s.id} | ${s.title} | now: ${s.owner_label || "unassigned"} | why: ${s.why ?? ""}`)].join("\n"),
    )
    .join("\n\n");

  let changes: { id: string; owner_label: string; title: string }[] = [];
  await runAgent({
    modelId: settings.model_quick,
    system: `You decide who does each open step of a venture's plan in Parterre Ventures, a studio where an AI team does the work so the business gets live and earning fast. Give every step the AI team can do to the right expert: ${TEAM.join(", ")}. The team researches, drafts, designs, costs, writes copy and listings, prepares documents, shortlists and set-up instructions. A person keeps a step only if it truly needs them: approving spend over $20, contacting anyone outside the studio, publishing or posting anything public, signing, registering or opening accounts in their own name, paying, or something physical. When a person keeps a step, keep it short and reword it so the team prepares everything first (for example "Approve and send the supplier enquiry the team drafted"); if the preparation is real work, it is fine for the person's step to stay as it is. Call set_owners once with every step.`,
    context: "Open steps, by part:",
    turns: [{ role: "user", text }],
    tools: [TOOL],
    execute: async (_name, input) => {
      const raw = (input as { steps?: unknown }).steps;
      changes = (Array.isArray(raw) ? raw : [])
        .map((x) => x as { id: string; owner_label: string; title: string })
        .filter((x) => ids.has(String(x.id)) && String(x.owner_label ?? "").trim())
        .map((x) => ({ id: String(x.id), owner_label: String(x.owner_label).trim().slice(0, 60), title: String(x.title ?? "").trim().slice(0, 160) }));
      return "Saved.";
    },
    effort: "low",
    maxSteps: 2,
    onUsage: usageRecorder(admin, ventureId, "pathway-rebalance"),
  });

  let moved = 0;
  for (const c of changes) {
    const old = before.get(c.id)!;
    const toTeam = TEAM.includes(c.owner_label) && !TEAM.includes(old.owner_label ?? "");
    if (toTeam) moved++;
    if (c.owner_label === old.owner_label && (!c.title || c.title === old.title)) continue;
    const upd = { owner_label: c.owner_label, ...(c.title ? { title: c.title } : {}) };
    const r = await admin.from("pathway_steps").update(TEAM.includes(c.owner_label) ? { ...upd, owner_user_id: null } : upd).eq("id", c.id).eq("venture_id", ventureId);
    // Before the step-guides update there is no owner_user_id column.
    if (r.error) await admin.from("pathway_steps").update(upd).eq("id", c.id).eq("venture_id", ventureId);
  }
  return moved;
}
