import { chooseOption, replyInThread, toggleCheck } from "@/app/actions";
import { parseBlocks, type Responses } from "@/lib/blocks";
import { when } from "@/lib/format";
import { renderMarkdown } from "@/lib/markdown";

export interface Msg {
  id: string;
  parent_id: string | null;
  author_type: string;
  author_id: string | null;
  agent_name: string | null;
  body: string;
  blocks: unknown;
  responses: unknown;
  created_at: string;
  profiles: { full_name: string | null; email: string } | null;
}

function whoOf(m: Msg, meId: string) {
  if (m.author_type === "user") return m.author_id === meId ? "You" : (m.profiles?.full_name ?? m.profiles?.email ?? "Someone");
  if (m.author_type === "system") return "Studio";
  return m.agent_name ?? "Project Manager";
}

/** Tick-boxes and one-tap questions under a Project Manager message. */
export function MessageBlocks({ m, canAnswer }: { m: Msg; canAnswer: boolean }) {
  const blocks = parseBlocks(m.blocks);
  if (!blocks.length) return null;
  const responses = (m.responses ?? {}) as Responses;
  return (
    <div className="blocks">
      {blocks.map((b) => {
        const r = responses[b.id] ?? {};
        if (b.type === "checklist") {
          const done = new Set(r.checked ?? []);
          return (
            <form key={b.id} className="checklist">
              <p className="block-title">{b.title}</p>
              {b.items.map((item, i) => (
                <button
                  key={i}
                  className={`check-row${done.has(i) ? " on" : ""}`}
                  formAction={toggleCheck.bind(null, m.id, b.id, i)}
                  disabled={!canAnswer}
                  role="checkbox"
                  aria-checked={done.has(i)}
                >
                  <span className="box" aria-hidden="true">
                    {done.has(i) && (
                      <svg viewBox="0 0 16 16" width="12" height="12">
                        <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" />
                      </svg>
                    )}
                  </span>
                  <span>{item}</span>
                </button>
              ))}
            </form>
          );
        }
        return (
          <form key={b.id} className="choice">
            <p className="block-title">{b.question}</p>
            <div className="row" style={{ gap: 8 }}>
              {b.options.map((o) => (
                <button
                  key={o}
                  className={`option${r.chose === o ? " on" : ""}`}
                  formAction={chooseOption.bind(null, m.id, b.id, o)}
                  disabled={!canAnswer || !!r.chose}
                  aria-pressed={r.chose === o}
                >
                  {o}
                </button>
              ))}
            </div>
            {r.chose && <p className="small muted">Answered{r.by ? ` by ${r.by}` : ""}.</p>}
          </form>
        );
      })}
    </div>
  );
}

/** One message with its thread of replies underneath. */
export function MessageCard({
  m,
  replies,
  meId,
  ventureId,
  canAnswer,
  tag,
}: {
  m: Msg;
  replies: Msg[];
  meId: string;
  ventureId: string;
  canAnswer: boolean;
  /** A short status shown beside the time, such as Newest or Answered. */
  tag?: { label: string; tone?: "accent" | "quiet" };
}) {
  const mine = m.author_type === "user" && m.author_id === meId;
  const isAgent = m.author_type === "pm" || m.author_type === "specialist";
  return (
    <article className={`message${mine ? " mine" : ""}${isAgent ? " agent" : ""}${m.author_type === "system" ? " system" : ""}`}>
      <header className="who">
        <span className={`badge${isAgent ? " pm" : mine ? " me" : ""}`} aria-hidden="true">
          {isAgent ? "PM" : m.author_type === "system" ? "!" : whoOf(m, meId).slice(0, 1).toUpperCase()}
        </span>
        <span className="name">{isAgent ? "Your Project Manager" : whoOf(m, meId)}</span>
        <span className="time">{when(m.created_at)}</span>
        {tag && <span className={`msg-tag${tag.tone === "quiet" ? " quiet" : ""}`}>{tag.label}</span>}
      </header>
      <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(m.body) }} />
      <MessageBlocks m={m} canAnswer={canAnswer} />
      {(replies.length > 0 || (canAnswer && !mine)) && (
        <div className="thread-replies">
          {replies.map((r) => (
            <div key={r.id} className="reply">
              <span className="who">
                {whoOf(r, meId)} · {when(r.created_at)}
              </span>
              <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(r.body) }} />
            </div>
          ))}
          {canAnswer && !mine && (
            <form action={replyInThread.bind(null, ventureId, m.id)} className="reply-box">
              <input name="body" required placeholder="Reply in thread" aria-label="Reply in thread" autoComplete="off" />
              <button className="btn quiet">Reply</button>
            </form>
          )}
        </div>
      )}
    </article>
  );
}
