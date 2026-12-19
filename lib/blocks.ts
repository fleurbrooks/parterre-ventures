/** Interactive parts a Project Manager message can carry. */
export type Block =
  | { id: string; type: "checklist"; title: string; items: string[] }
  | { id: string; type: "choice"; question: string; options: string[] }
  | { id: string; type: "visuals"; title: string; items: { label: string; svg: string }[] }
  | { id: string; type: "docs"; items: { id: string; title: string }[] }
  | { id: string; type: "files"; items: { id: string; name: string; mime: string }[] }
  | { id: string; type: "rename"; name: string; one_liner: string; reason: string };

/** Blocks that ask people for something (a tap or a tick), as opposed to ones that only show things. */
export const isAsk = (b: Block): b is Extract<Block, { type: "checklist" | "choice" | "rename" }> =>
  b.type === "checklist" || b.type === "choice" || b.type === "rename";

/** Is any question or tick-list on this message still unanswered? */
export function hasOpenAsk(blocks: Block[], r: Responses) {
  return blocks.some((b) =>
    b.type === "choice" || b.type === "rename" ? !r[b.id]?.chose : b.type === "checklist" ? (r[b.id]?.checked?.length ?? 0) < b.items.length : false,
  );
}

export type Responses = Record<string, { checked?: number[]; chose?: string; by?: string; /** Answered in their own words. */ own?: boolean }>;

export function parseBlocks(v: unknown): Block[] {
  return Array.isArray(v) ? (v as Block[]).filter((b) => b && typeof b.id === "string") : [];
}

/** One line per block, for the Project Manager's own memory of what it asked and what came back. */
export function describeBlocks(blocks: Block[], responses: Responses) {
  return blocks
    .map((b) => {
      const r = responses[b.id] ?? {};
      if (b.type === "visuals") return `[Showed sketches "${b.title}": ${b.items.map((i) => i.label).join(" / ")}]`;
      if (b.type === "rename")
        return `[Suggested renaming the venture to "${b.name}": ${r.chose === "rename" ? `renamed${r.by ? ` by ${r.by}` : ""}` : r.chose === "keep" ? "kept the current name" : "not answered yet"}]`;
      if (b.type === "docs") return `[Linked documents: ${b.items.map((i) => i.title).join(", ")}]`;
      if (b.type === "files") return `[Attached: ${b.items.map((i) => i.name).join(", ")}]`;
      if (b.type === "checklist") {
        const done = new Set(r.checked ?? []);
        return `[Checklist "${b.title}": ${b.items.map((it, i) => `${done.has(i) ? "✓" : "☐"} ${it}`).join("; ")}]`;
      }
      return `[Question "${b.question}" (options: ${b.options.join(" / ")}): ${r.chose ? `${r.own ? "answered in their own words" : "answered"} "${r.chose}"${r.by ? ` by ${r.by}` : ""}` : "not answered yet"}]`;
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
  if (!hasOpenAsk(blocks, (m.responses ?? {}) as Responses)) return false;
  const answeredInWords = others.some(
    (o) => o.author_type === "user" && (o.parent_id === m.id || (!o.parent_id && o.created_at > m.created_at)),
  );
  return !answeredInWords;
}

/**
 * Keep a sketch safe to show: SVG only, no scripts, no event handlers, no outside content.
 * Sketches are also shown as images, which never run scripts.
 */
export function cleanSvg(raw: string): string | null {
  let svg = String(raw ?? "").trim();
  const start = svg.indexOf("<svg");
  const end = svg.lastIndexOf("</svg>");
  if (start < 0 || end < 0 || svg.length > 40_000) return null;
  svg = svg.slice(start, end + 6);
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, "")
    .replace(/(href|xlink:href)\s*=\s*("(?!#)[^"]*"|'(?!#)[^']*')/gi, "");
  if (!/xmlns=/.test(svg)) svg = svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  return svg;
}

/** Turn mentions of saved documents into links. Works on rendered HTML, outside tags only. */
export function linkDocs(html: string, docs: { id: string; title: string }[], hrefFor: (id: string) => string) {
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  let out = html;
  for (const d of [...docs].filter((d) => d.title.trim().length >= 6).sort((a, b) => b.title.length - a.title.length)) {
    const needle = esc(d.title.trim());
    const parts = out.split(/(<[^>]+>)/);
    let inLink = false;
    let done = false;
    for (let i = 0; i < parts.length && !done; i++) {
      const p = parts[i];
      if (p.startsWith("<")) {
        if (/^<a[\s>]/i.test(p)) inLink = true;
        else if (/^<\/a>/i.test(p)) inLink = false;
        continue;
      }
      const at = inLink ? -1 : p.indexOf(needle);
      if (at >= 0) {
        parts[i] = `${p.slice(0, at)}<a class="doc-link" href="${hrefFor(d.id)}">${needle}</a>${p.slice(at + needle.length)}`;
        done = true;
      }
    }
    out = parts.join("");
  }
  return out;
}
