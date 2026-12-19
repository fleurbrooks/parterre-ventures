import { answerChoiceOwn, answerRename, chooseOption, replyInThread, toggleCheck } from "@/app/actions";
import Link from "next/link";
import { linkDocs, parseBlocks, type Responses } from "@/lib/blocks";
import { when } from "@/lib/format";
import { renderMarkdown } from "@/lib/markdown";

export interface Msg {
  id: string;
  venture_id?: string;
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
export function MessageBlocks({ m, canAnswer, ventureId, isOwner = false }: { m: Msg; canAnswer: boolean; ventureId?: string; isOwner?: boolean }) {
  const blocks = parseBlocks(m.blocks);
  if (!blocks.length) return null;
  const responses = (m.responses ?? {}) as Responses;
  return (
    <div className="blocks">
      {blocks.map((b) => {
        const r = responses[b.id] ?? {};
        if (b.type === "visuals") {
          return (
            <div key={b.id} className="visuals">
              <p className="block-title">{b.title}</p>
              <div className="visuals-grid">
                {b.items.map((it, i) => (
                  <figure key={i} className="sketch">
                    {/* Shown as an image so nothing inside it can run. */}
                    <img src={`data:image/svg+xml;base64,${Buffer.from(it.svg).toString("base64")}`} alt={it.label} />
                    <figcaption>{it.label}</figcaption>
                  </figure>
                ))}
              </div>
              <p className="small muted" style={{ margin: 0 }}>Rough concepts from your PM, to help you choose a direction.</p>
            </div>
          );
        }
        if (b.type === "rename") {
          return (
            <form key={b.id} className="rename-card">
              <p className="block-title">A name for this venture</p>
              <p className="rename-name">{b.name}</p>
              {b.one_liner && <p className="small muted" style={{ margin: 0 }}>{b.one_liner}</p>}
              {b.reason && <p className="small" style={{ margin: 0 }}>{b.reason}</p>}
              {r.chose ? (
                <p className="small muted" style={{ margin: 0 }}>
                  {r.chose === "rename" ? `Renamed${r.by ? ` by ${r.by}` : ""}.` : "Kept the current name."}
                </p>
              ) : (
                isOwner &&
                canAnswer && (
                  <div className="row" style={{ gap: 8 }}>
                    <button className="btn" formAction={answerRename.bind(null, m.id, b.id, true)}>
                      Rename to {b.name}
                    </button>
                    <button className="btn ghost" formAction={answerRename.bind(null, m.id, b.id, false)}>
                      Keep the current name
                    </button>
                  </div>
                )
              )}
            </form>
          );
        }
        if (b.type === "files") {
          return (
            <div key={b.id} className="msg-files">
              {b.items.map((f) =>
                f.mime.startsWith("image/") ? (
                  <a key={f.id} href={`/api/files/${f.id}`} target="_blank" rel="noreferrer" className="msg-file-img">
                    <img src={`/api/files/${f.id}`} alt={f.name} loading="lazy" />
                  </a>
                ) : (
                  <a key={f.id} href={`/api/files/${f.id}?download`} className="msg-file">
                    <span aria-hidden="true">📎</span> {f.name}
                  </a>
                ),
              )}
            </div>
          );
        }
        if (b.type === "docs") {
          return (
            <div key={b.id} className="doc-cards">
              {b.items.map((d) => (
                <Link key={d.id} href={`/ventures/${ventureId ?? m.venture_id ?? ""}/deliverables/${d.id}`} className="doc-card">
                  <span className="doc-icon" aria-hidden="true">
                    <svg viewBox="0 0 20 20" width="18" height="18"><path d="M5 2.5h7l3.5 3.5V17a.5.5 0 0 1-.5.5H5a.5.5 0 0 1-.5-.5V3a.5.5 0 0 1 .5-.5zM12 2.5V6h3.5M7 10h6M7 13h6" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>
                  </span>
                  <span>
                    <span className="doc-title">{d.title}</span>
                    <span className="small muted">Saved document · Open</span>
                  </span>
                </Link>
              ))}
            </div>
          );
        }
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
          <div key={b.id} className="choice">
            <form>
              <p className="block-title">{b.question}</p>
              <div className="row" style={{ gap: 8 }}>
                {b.options.map((o) => (
                  <button
                    key={o}
                    className={`option${r.chose === o && !r.own ? " on" : ""}`}
                    formAction={chooseOption.bind(null, m.id, b.id, o)}
                    disabled={!canAnswer || !!r.chose}
                    aria-pressed={r.chose === o && !r.own}
                  >
                    {o}
                  </button>
                ))}
              </div>
            </form>
            {!r.chose && canAnswer && (
              <details className="own-answer">
                <summary>Something else? Write your own answer or ask for other options</summary>
                <form className="stack" style={{ gap: 8, marginTop: 8 }}>
                  <input type="hidden" name="block" value={b.id} />
                  <textarea name="own" rows={2} placeholder="Your answer, or what you'd like the options to cover" aria-label={`Your own answer to: ${b.question}`} />
                  <div className="row" style={{ gap: 8 }}>
                    <button className="btn small" name="mode" value="own" formAction={answerChoiceOwn.bind(null, m.id, b.id)}>
                      Send my answer
                    </button>
                    <button className="btn ghost small" name="mode" value="more" formAction={answerChoiceOwn.bind(null, m.id, b.id)}>
                      Suggest other options
                    </button>
                  </div>
                </form>
              </details>
            )}
            {r.chose && (
              <p className="small muted">
                {r.own ? (r.chose === "Asked for other options" ? "Asked for other options" : `Answered in words: “${r.chose}”`) : "Answered"}
                {r.by ? ` by ${r.by}` : ""}.
              </p>
            )}
          </div>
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
  docs = [],
  isOwner = false,
}: {
  m: Msg;
  replies: Msg[];
  meId: string;
  ventureId: string;
  canAnswer: boolean;
  /** A short status shown beside the time, such as Newest or Answered. */
  tag?: { label: string; tone?: "accent" | "quiet" };
  /** Saved documents; mentions of their titles become links. */
  docs?: { id: string; title: string }[];
  isOwner?: boolean;
}) {
  const mine = m.author_type === "user" && m.author_id === meId;
  const isAgent = m.author_type === "pm" || m.author_type === "specialist";
  return (
    <article id={`m-${m.id}`} className={`message${mine ? " mine" : ""}${isAgent ? " agent" : ""}${m.author_type === "system" ? " system" : ""}`}>
      <header className="who">
        <span className={`badge${isAgent ? " pm" : mine ? " me" : ""}`} aria-hidden="true">
          {m.author_type === "specialist" && m.agent_name ? m.agent_name.split(" ").map((w) => w[0]).join("").slice(0, 2) : isAgent ? "PM" : m.author_type === "system" ? "!" : whoOf(m, meId).slice(0, 1).toUpperCase()}
        </span>
        <span className="name">{m.author_type === "specialist" && m.agent_name ? `Your ${m.agent_name}` : isAgent ? "Your Project Manager" : whoOf(m, meId)}</span>
        <span className="time">{when(m.created_at)}</span>
        {tag && <span className={`msg-tag${tag.tone === "quiet" ? " quiet" : ""}`}>{tag.label}</span>}
      </header>
      <div
        className="prose"
        dangerouslySetInnerHTML={{
          __html: isAgent && docs.length ? linkDocs(renderMarkdown(m.body), docs, (d) => `/ventures/${ventureId}/deliverables/${d}`) : renderMarkdown(m.body),
        }}
      />
      <MessageBlocks m={m} canAnswer={canAnswer} ventureId={ventureId} isOwner={isOwner} />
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
