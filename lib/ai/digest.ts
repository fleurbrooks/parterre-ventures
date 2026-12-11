import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { runAgent, type ToolDef } from "./llm";
import { getSettings, usageRecorder } from "./pm";

export type Digest = { summary: string; topics: { title: string; line: string; message_id: string; open: boolean }[] };

const TOOL: ToolDef = {
  name: "save_digest",
  description: "Save the conversation summary and its topics.",
  input_schema: {
    type: "object",
    properties: {
      summary: { type: "string", description: "Two or three plain sentences: where things stand and what was decided lately." },
      topics: {
        type: "array",
        description: "Three to eight main topics, most recent first.",
        items: {
          type: "object",
          properties: {
            title: { type: "string", description: "Two to five words." },
            line: { type: "string", description: "One short sentence: what was said or decided." },
            message_id: { type: "string", description: "The id of the message where the topic is best read." },
            open: { type: "boolean", description: "True if it still needs an answer or decision." },
          },
          required: ["title", "line", "message_id", "open"],
          additionalProperties: false,
        },
      },
    },
    required: ["summary", "topics"],
    additionalProperties: false,
  },
};

/** Summarise a venture's conversation into topics, with the quick (cheapest) model. */
export async function refreshDigest(ventureId: string) {
  const admin = createAdminClient();
  const settings = await getSettings(admin);
  const { data } = await admin
    .from("messages")
    .select("id,parent_id,author_type,body,created_at,profiles:author_id(full_name,email)")
    .eq("venture_id", ventureId)
    .is("task_id", null)
    .order("created_at", { ascending: false })
    .limit(80);
  const rows = (data ?? []).reverse();
  if (rows.length < 2) return;
  const ids = new Set(rows.map((m) => m.id));
  const text = rows
    .map((m) => {
      const p = m.profiles as { full_name?: string | null; email?: string } | null;
      const who = m.author_type === "user" ? (p?.full_name ?? p?.email?.split("@")[0] ?? "Founder") : m.author_type === "pm" ? "PM" : "Studio";
      return `[id=${m.id}] ${m.created_at.slice(0, 10)} ${who}${m.parent_id ? " (reply)" : ""}: ${m.body.replace(/\s+/g, " ").slice(0, 500)}`;
    })
    .join("\n");

  let digest: Digest | null = null;
  await runAgent({
    modelId: settings.model_quick,
    system:
      "You summarise a venture team's conversation with its AI Project Manager for a founder who skims. Plain Australian English, no jargon. Call save_digest once. Link each topic to the message id where it is best read (prefer the PM's message that settles it).",
    context: "Messages, oldest first:",
    turns: [{ role: "user", text }],
    tools: [TOOL],
    execute: async (_name, input) => {
      const raw = input as unknown as Digest;
      digest = {
        summary: String(raw.summary ?? "").slice(0, 600),
        topics: (Array.isArray(raw.topics) ? raw.topics : [])
          .filter((t) => ids.has(String(t.message_id)))
          .slice(0, 8)
          .map((t) => ({ title: String(t.title).slice(0, 60), line: String(t.line ?? "").slice(0, 200), message_id: String(t.message_id), open: t.open === true })),
      };
      return "Saved.";
    },
    effort: "low",
    maxSteps: 2,
    onUsage: usageRecorder(admin, ventureId, "conversation-summary"),
  });
  if (digest) await admin.from("ventures").update({ pm_digest: digest, pm_digest_at: new Date().toISOString() }).eq("id", ventureId);
}
