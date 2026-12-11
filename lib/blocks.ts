/** Interactive parts a Project Manager message can carry. */
export type Block =
  | { id: string; type: "checklist"; title: string; items: string[] }
  | { id: string; type: "choice"; question: string; options: string[] };

export type Responses = Record<string, { checked?: number[]; chose?: string; by?: string }>;

export function parseBlocks(v: unknown): Block[] {
  return Array.isArray(v) ? (v as Block[]).filter((b) => b && typeof b.id === "string") : [];
}

/** One line per block, for the Project Manager's own memory of what it asked and what came back. */
export function describeBlocks(blocks: Block[], responses: Responses) {
  return blocks
    .map((b) => {
      const r = responses[b.id] ?? {};
      if (b.type === "checklist") {
        const done = new Set(r.checked ?? []);
        return `[Checklist "${b.title}": ${b.items.map((it, i) => `${done.has(i) ? "✓" : "☐"} ${it}`).join("; ")}]`;
      }
      return `[Question "${b.question}" (options: ${b.options.join(" / ")}): ${r.chose ? `answered "${r.chose}"${r.by ? ` by ${r.by}` : ""}` : "not answered yet"}]`;
    })
    .join("\n");
}

type Reply = { parent_id: string | null; author_type: string; created_at: string };

/**
 * Does a Project Manager message still need an answer? Not if every question and tick-list on it
 * has been answered, and not if someone has replied to it in its thread or written to the PM since,
 * because the PM reads those as the answer.
 */
export function stillNeedsAnswer(m: { id: string; blocks: unknown; responses: unknown; created_at: string }, others: Reply[]) {
  const blocks = parseBlocks(m.blocks);
  if (!blocks.length) return false;
  const r = (m.responses ?? {}) as Responses;
  const open = blocks.some((b) => (b.type === "choice" ? !r[b.id]?.chose : (r[b.id]?.checked?.length ?? 0) < b.items.length));
  if (!open) return false;
  const answeredInWords = others.some(
    (o) => o.author_type === "user" && (o.parent_id === m.id || (!o.parent_id && o.created_at > m.created_at)),
  );
  return !answeredInWords;
}
