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
