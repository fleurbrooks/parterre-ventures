import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { runAgent, type Turn } from "./llm";
import { SPECIALISTS, getSettings, usageRecorder } from "./pm";
import { EXPERTS } from "@/lib/pathway";

type Admin = ReturnType<typeof createAdminClient>;

const PM_PERSONA = "Project Manager: runs each venture's plan day to day, briefs the specialists, keeps steps small and moving, and brings the founder the decisions that matter.";

export function personaOf(key: string) {
  return key === "pm" ? PM_PERSONA : (SPECIALISTS as Record<string, string>)[key] ?? null;
}

/** Playbook notes that apply to a venture, for every expert (or one). Empty before the update is run. */
export async function playbookFor(admin: Admin, ventureId: string, expert?: string) {
  let q = admin.from("expert_notes").select("expert,body,venture_ids").order("created_at", { ascending: false }).limit(60);
  if (expert) q = q.eq("expert", expert);
  const { data, error } = await q;
  if (error) return [];
  return (data ?? []).filter((n) => !n.venture_ids || (n.venture_ids as string[]).includes(ventureId)) as { expert: string; body: string }[];
}

/** One expert replies to Fleur in the Experts room, with the whole portfolio in view. */
export async function runExpertChat(expert: string) {
  const persona = personaOf(expert);
  if (!persona) return;
  const admin = createAdminClient();
  const settings = await getSettings(admin);
  const [{ data: ventures }, { data: mods }, { data: notes }, { data: msgs }] = await Promise.all([
    admin.from("ventures").select("id,name,one_liner,stage,status").neq("status", "archived").order("created_at"),
    admin.from("pathway_modules").select("venture_id,title,expert"),
    admin.from("expert_notes").select("body,venture_ids,created_at").eq("expert", expert).order("created_at", { ascending: false }).limit(40),
    admin.from("expert_messages").select("role,body,created_at").eq("expert", expert).order("created_at", { ascending: false }).limit(30),
  ]);
  const vname = new Map((ventures ?? []).map((v) => [v.id, v.name]));
  const context = [
    "# The Studio's ventures",
    ...(ventures ?? []).map((v) => {
      const mine = (mods ?? []).filter((m) => m.venture_id === v.id && m.expert === expert).map((m) => m.title);
      return `- ${v.name} (${v.stage ?? "idea"}, ${v.status})${v.one_liner ? `: ${v.one_liner}` : ""}${mine.length ? ` · you lead: ${mine.join(", ")}` : ""}`;
    }),
    "",
    "# Your playbook so far (guidance Fleur has settled on with you)",
    ...((notes ?? []).length
      ? (notes ?? []).map((n) => `- ${n.body} [applies to: ${n.venture_ids ? (n.venture_ids as string[]).map((id) => vname.get(id) ?? "a venture").join(", ") : "all ventures"}]`)
      : ["- nothing yet"]),
  ].join("\n");

  const turns: Turn[] = [];
  for (const m of (msgs ?? []).reverse()) {
    const role = m.role === "user" ? "user" : "assistant";
    const last = turns[turns.length - 1];
    if (last && last.role === role) last.text += `\n\n${m.body}`;
    else turns.push({ role, text: m.body });
  }
  while (turns.length && turns[0].role !== "user") turns.shift();
  if (!turns.length || turns[turns.length - 1].role !== "user") return;

  let suggestion: string | null = null;
  const name = EXPERTS[expert]?.name ?? "expert";
  try {
    const r = await runAgent({
      modelId: settings.model_specialist,
      system: `You are the ${persona}
You are one of the AI experts in Parterre Ventures, a venture studio in Brisbane owned by Fleur, who founded every venture. Here Fleur talks with you directly, at Studio level, to understand how you think and to shape the guidance you bring to every venture. You are an AI and say so if asked.
- Explain your angle plainly; she may be new to business. Be honest: say what is evidence, what is opinion and what is folklore, and how you would test an idea cheaply.
- When she brings an idea, say whether it fits each venture, which venture to try it on first, how to measure it and what it might cost (AUD).
- When the conversation settles on guidance worth keeping, call suggest_note once with a short, standalone playbook note (one to three sentences) that Project Managers and experts can follow. Fleur decides whether to add it and to which ventures.
- Keep replies under about 200 words, in plain markdown, Australian English.`,
      context,
      turns,
      tools: [
        {
          name: "suggest_note",
          description: "Suggest a playbook note Fleur can add to your playbook for one, some or all ventures.",
          input_schema: { type: "object", properties: { note: { type: "string" } }, required: ["note"], additionalProperties: false },
        },
      ],
      execute: async (_n, input) => {
        suggestion = String((input as { note?: unknown }).note ?? "").trim().slice(0, 600) || null;
        return "Shown to Fleur with an Add to playbook button.";
      },
      effort: "medium",
      maxSteps: 3,
      onUsage: usageRecorder(admin, null, `expert-room:${expert}`),
    });
    await admin.from("expert_messages").insert({
      expert,
      role: "expert",
      body: r.refused ? "I can't help with that one. Could you put it another way?" : r.text || "(no reply)",
      suggestion,
    });
  } catch (e) {
    console.error("Expert chat failed", (e as Error).message);
    await admin.from("expert_messages").insert({ expert, role: "expert", body: `Sorry, I couldn't reply just now. Please send that again in a moment. (${name})` });
  }
}
