import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { ventureAccess } from "@/lib/access";
import { aud, when } from "@/lib/format";
import { isAsk, parseBlocks, stillNeedsAnswer } from "@/lib/blocks";
import { postMessage } from "@/app/actions";
import { AutoRefresh } from "@/components/AutoRefresh";
import { MessageCard, type Msg } from "@/components/Message";
import { SubmitButton } from "@/components/SubmitButton";
import { Uploader } from "@/components/Uploader";
import { DraftText, SentConfirmed } from "@/components/Draft";
import { HashOpener } from "@/components/HashOpener";
import type { Digest } from "@/lib/ai/digest";

export const maxDuration = 300;

const Chevron = () => (
  <svg className="chev" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <path d="M4 7l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

const dayKey = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Brisbane" }).format(new Date(iso));
const dayLabel = (iso: string) => {
  const k = dayKey(iso);
  const today = dayKey(new Date().toISOString());
  const yesterday = dayKey(new Date(Date.now() - 864e5).toISOString());
  if (k === today) return "Today";
  if (k === yesterday) return "Yesterday";
  return new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Brisbane", weekday: "long", day: "numeric", month: "long" }).format(new Date(iso));
};
/** A short plain preview of a message. */
const preview = (s: string) => {
  const t = s.replace(/[*_#>`[\]]/g, "").replace(/\s+/g, " ").trim();
  return t.length > 110 ? `${t.slice(0, 107).trimEnd()}…` : t;
};

const DECISION: Record<string, string> = { pending: "Waiting for a decision", approved: "Approved", declined: "Declined", question: "Question asked" };

/** Talk to your PM: write at the top, past conversations folded by day, and everything related to hand. */
export default async function Conversation({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sent?: string; problem?: string }>;
}) {
  const { id } = await params;
  const { sent, problem } = await searchParams;
  const { supabase, profile } = await requireProfile();
  const { data: v } = await supabase.from("ventures").select("*").eq("id", id).maybeSingle();
  if (!v) notFound();
  const access = await ventureAccess(supabase, profile, id);
  if (!access.can("conversation", "view")) notFound();
  const canAnswer = access.can("conversation", "edit") && v.status !== "archived";

  const cols = "id,parent_id,author_type,author_id,agent_name,body,blocks,responses,created_at,profiles:author_id(full_name,email)";
  // Discussions on individual steps live on each step's page.
  // Access was checked above, so read with the server's own client: the same read the PM uses.
  const admin = createAdminClient();
  let { data, error } = await admin.from("messages").select(cols).eq("venture_id", id).is("task_id", null).order("created_at", { ascending: false }).limit(200);
  if (error) {
    console.error("conversation: messages with task filter", error);
    ({ data, error } = await admin.from("messages").select(cols).eq("venture_id", id).order("created_at", { ascending: false }).limit(200));
  }
  if (error) {
    console.error("conversation: messages with authors", error);
    // Last resort: the messages without author names.
    const plain = await admin
      .from("messages")
      .select("id,parent_id,author_type,author_id,agent_name,body,blocks,responses,created_at")
      .eq("venture_id", id)
      .order("created_at", { ascending: false })
      .limit(200);
    data = (plain.data ?? null) as unknown as typeof data;
    error = plain.error;
  }
  if (error) console.error("conversation: messages", error);
  const loadFailed = !!error;
  const loadReason = error?.message ?? "";

  const [stepTalk, dels, files, decisions, allDocs] = await Promise.all([
    access.can("tasks", "view")
      ? supabase.from("messages").select("task_id,created_at,tasks:task_id(id,title,status)").eq("venture_id", id).not("task_id", "is", null).order("created_at", { ascending: false }).limit(300)
      : Promise.resolve({ data: [] }),
    access.can("deliverables", "view")
      ? supabase.from("deliverables").select("id,title,kind,created_at").eq("venture_id", id).order("created_at", { ascending: false }).limit(12)
      : Promise.resolve({ data: [] }),
    access.can("deliverables", "view")
      ? supabase.from("venture_files").select("id,kind,name,url,created_at").eq("venture_id", id).order("created_at", { ascending: false }).limit(12)
      : Promise.resolve({ data: [] }),
    access.can("approvals", "view")
      ? supabase.from("approvals").select("id,title,status,est_cost_aud,created_at").eq("venture_id", id).order("created_at", { ascending: false }).limit(12)
      : Promise.resolve({ data: [] }),
    access.can("deliverables", "view")
      ? supabase.from("deliverables").select("id,title").eq("venture_id", id).order("created_at", { ascending: false }).limit(200)
      : Promise.resolve({ data: [] }),
  ]);
  const docLinks = (allDocs.data ?? []) as { id: string; title: string }[];

  const all = ((data ?? []) as unknown as Msg[]).reverse();
  const ids = new Set(all.map((m) => m.id));
  const replies = new Map<string, Msg[]>();
  for (const m of all) if (m.parent_id && ids.has(m.parent_id)) replies.set(m.parent_id, [...(replies.get(m.parent_id) ?? []), m]);
  // Just sent and no reply yet: keep checking so the reply appears without a refresh.
  const waiting = !!sent && !loadFailed && all.length > 0 && all[all.length - 1].author_type === "user";
  const top = all.filter((m) => !m.parent_id || !ids.has(m.parent_id));
  // A question counts as answered once someone taps an answer, replies in its thread, or writes to the PM after it.
  const needsAnswer = (m: Msg) => m.author_type === "pm" && stillNeedsAnswer(m, all);

  // Newest at the top, everywhere: days newest first, and newest first within each day.
  const days: { key: string; label: string; msgs: Msg[] }[] = [];
  for (const m of [...top].reverse()) {
    const k = dayKey(m.created_at);
    const d = days.find((x) => x.key === k);
    if (d) d.msgs.push(m);
    else days.push({ key: k, label: dayLabel(m.created_at), msgs: [m] });
  }
  const newestId = top.length ? top[top.length - 1].id : null;

  // What the PM is waiting on: its latest question or checklist that still needs answering.
  // Older unanswered ones are kept, but marked as earlier so it is clear which one matters now.
  const openAsks = [...top].reverse().filter((m) => m.author_type === "pm" && needsAnswer(m));
  const currentAsk = openAsks[0] ?? null;
  const hasBlocks = (m: Msg) => parseBlocks(m.blocks).some(isAsk);
  const tagFor = (m: Msg): { label: string; tone?: "accent" | "quiet" } | undefined => {
    if (currentAsk && m.id === currentAsk.id) return { label: "Waiting on you" };
    if (needsAnswer(m) && m.author_type === "pm") return { label: "Earlier question", tone: "quiet" };
    if (hasBlocks(m)) return { label: "Answered", tone: "quiet" };
    if (m.id === newestId) return { label: "Newest" };
    return undefined;
  };

  type StepRow = { task_id: string; created_at: string; tasks: { id: string; title: string; status: string } | null };
  const steps = new Map<string, { id: string; title: string; status: string; count: number; last: string }>();
  for (const r of (stepTalk.data ?? []) as unknown as StepRow[]) {
    if (!r.tasks) continue;
    const s = steps.get(r.task_id);
    if (s) s.count++;
    else steps.set(r.task_id, { ...r.tasks, count: 1, last: r.created_at });
  }
  const stepList = [...steps.values()];
  const digest = (v.pm_digest ?? null) as Digest | null;
  const delList = (dels.data ?? []) as { id: string; title: string; kind: string; created_at: string }[];
  const fileList = (files.data ?? []) as { id: string; kind: string; name: string; url: string | null; created_at: string }[];
  const decList = (decisions.data ?? []) as { id: string; title: string; status: string; est_cost_aud: number | null; created_at: string }[];

  return (
    <>
      <AutoRefresh active={v.pm_busy || waiting} ms={2500} />
      <div className="two">
        <div className="stack" style={{ gap: 28, minWidth: 0 }}>
          {sent && (
            <div id="sent" className="card sent-note" role="status">
              <SentConfirmed draftKeys={[`msg-${id}`]} />
              <p className="eyebrow">Sent to your Project Manager</p>
              <p style={{ margin: 0 }}>
                {loadFailed
                  ? "It was sent. The conversation below didn't load this time; refresh to see it."
                  : waiting
                  ? "It's saved at the top of the history below. The reply will appear above it, marked Newest, usually within a couple of minutes, and any new steps show up on Home. You can leave this page; the work carries on."
                  : currentAsk
                    ? "Your Project Manager has replied and has a question for you, just below under Waiting on you."
                    : "Your Project Manager has replied. It's at the top of the history below, marked Newest."}
              </p>
            </div>
          )}
          {problem && (
            <div id="sent" className="card problem-note" role="alert">
              <p className="eyebrow">Not sent yet</p>
              <p style={{ margin: 0 }}>That didn&apos;t go through, but your text is still in the box below. Press Send again in a moment.</p>
            </div>
          )}

          {digest && (digest.summary || digest.topics.length > 0) && (
            <section className="card stack digest" aria-labelledby="glance">
              <HashOpener />
              <div className="stack" style={{ gap: 4 }}>
                <h2 id="glance" className="h-serif" style={{ fontSize: 24 }}>At a glance</h2>
                {digest.summary && <p style={{ margin: 0 }}>{digest.summary}</p>}
              </div>
              {digest.topics.length > 0 && (
                <ul className="topics">
                  {digest.topics.map((t, i) => (
                    <li key={i}>
                      <a href={`#m-${t.message_id}`}>{t.title}</a>
                      {t.open && <span className="pill" style={{ marginLeft: 8 }}>Open</span>}
                      <span className="small muted" style={{ display: "block" }}>{t.line}</span>
                    </li>
                  ))}
                </ul>
              )}
              {stepList.length > 0 && (
                <p className="small muted" style={{ margin: 0 }}>
                  Talk about individual steps is kept on each step&apos;s page, listed under Related.
                </p>
              )}
            </section>
          )}

          {currentAsk && (
            <section className="waiting stack" style={{ gap: 12 }} aria-labelledby="waiting">
              <div className="stack" style={{ gap: 2 }}>
                <h2 id="waiting" className="h-serif">Waiting on you</h2>
                <p className="small muted" style={{ margin: 0 }}>
                  Your PM&apos;s latest question. Answer here and it carries on.
                  {openAsks.length > 1 ? ` ${openAsks.length - 1} earlier ${openAsks.length - 1 === 1 ? "question is" : "questions are"} marked in the history if you still want to answer.` : ""}
                </p>
              </div>
              <div className="messages">
                <MessageCard m={currentAsk} replies={replies.get(currentAsk.id) ?? []} meId={profile.id} ventureId={id} canAnswer={canAnswer} docs={docLinks} isOwner={profile.is_owner} />
              </div>
            </section>
          )}

          {canAnswer && (
            <section className="talk no-print" aria-labelledby="newmsg">
              <h2 id="newmsg" className="h-serif">Tell your PM anything</h2>
              <form action={postMessage.bind(null, id)} className="stack" style={{ gap: 14 }}>
                <label htmlFor="talk-body" style={{ color: "var(--muted)", fontWeight: 400 }}>
                  A question, an idea, or a long brief. Paste as much as you like; it is kept on this device until it sends.
                </label>
                <DraftText id="talk-body" draftKey={`msg-${id}`} name="body" required rows={4} placeholder="Ask a question, give direction, or share a brief" />
                <div className="row" style={{ gap: 16 }}>
                  <SubmitButton pending="Sending…" className="btn big">
                    Send to your PM
                  </SubmitButton>
                  <span className="small muted">The reply appears at the top of the history below, usually within two minutes.</span>
                </div>
              </form>
              <details className="peek">
                <summary>
                  Attach documents or images <Chevron />
                </summary>
                <div style={{ marginTop: 12 }}>
                  <Uploader ventureId={id} compact />
                </div>
              </details>
            </section>
          )}

          <section className="stack" style={{ gap: 14 }} aria-labelledby="history">
            <div className="spread" style={{ alignItems: "baseline" }}>
              <div className="stack" style={{ gap: 2 }}>
                <h2 id="history" className="h-serif">Conversation history</h2>
                <p className="small muted" style={{ margin: 0 }}>Newest at the top. Replies to a message sit underneath it.</p>
              </div>
              {v.pm_busy && !sent && (
                <p className="row small muted" style={{ gap: 10, margin: 0 }}>
                  <span className="dot live" /> Your PM is writing a reply
                </p>
              )}
            </div>
            {loadFailed && (
              <div className="card problem-note" role="alert">
                <p className="eyebrow">Couldn&apos;t load the conversation</p>
                <p style={{ margin: 0 }}>Something went wrong fetching messages. Refresh the page in a moment; nothing has been lost.</p>
                {loadReason && <p className="small muted" style={{ margin: 0 }}>Details: {loadReason}</p>}
              </div>
            )}
            {!loadFailed && days.length === 0 && (
              <p className="muted" style={{ margin: 0 }}>Nothing here yet. Write to your PM above and the conversation will collect here, folded by day.</p>
            )}
            {days.map((d, i) => {
              const ask = d.msgs.some(needsAnswer);
              const replyCount = d.msgs.reduce((n, m) => n + (replies.get(m.id)?.length ?? 0), 0);
              return (
                <details key={d.key} className="fold day" open={i === 0 || ask}>
                  <summary>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span className="fold-title">
                        {d.label}
                        {ask && <span className="pill" style={{ marginLeft: 10 }}>Needs your answer</span>}
                      </span>
                      <span className="fold-sub">{preview(d.msgs[0].body)}</span>
                    </span>
                    <span className="fold-count">
                      {d.msgs.length + replyCount} {d.msgs.length + replyCount === 1 ? "message" : "messages"}
                    </span>
                    <Chevron />
                  </summary>
                  <div className="fold-body">
                    <div className="messages">
                      {d.msgs.map((m) => (
                        <MessageCard key={m.id} m={m} replies={replies.get(m.id) ?? []} meId={profile.id} ventureId={id} canAnswer={canAnswer} tag={tagFor(m)} docs={docLinks} isOwner={profile.is_owner} />
                      ))}
                    </div>
                  </div>
                </details>
              );
            })}
          </section>
        </div>

        <aside className="stack" style={{ gap: 14 }} aria-label="Related">
          <p className="eyebrow" style={{ margin: 0 }}>Related</p>
          {access.can("tasks", "view") && (
            <details className="fold">
              <summary>
                <span style={{ flex: 1 }}>
                  <span className="fold-title">Step discussions</span>
                  <span className="fold-sub">Comments on individual steps</span>
                </span>
                <span className="fold-count">{stepList.length}</span>
                <Chevron />
              </summary>
              <div className="rows tile-rows">
                {stepList.length === 0 && <div className="small muted">Open any step from All work to discuss it on its own.</div>}
                {stepList.map((s) => (
                  <Link key={s.id} href={`/ventures/${id}/work/${s.id}`}>
                    <span>{s.title}</span>
                    <span className="meta">
                      {s.count} · {when(s.last)}
                    </span>
                  </Link>
                ))}
              </div>
            </details>
          )}
          {access.can("deliverables", "view") && (
            <details className="fold">
              <summary>
                <span style={{ flex: 1 }}>
                  <span className="fold-title">Documents from your PM</span>
                  <span className="fold-sub">Pitch, research and plans</span>
                </span>
                <span className="fold-count">{delList.length}</span>
                <Chevron />
              </summary>
              <div className="rows tile-rows">
                {delList.length === 0 && <div className="small muted">Your pitch and research will collect here.</div>}
                {delList.map((d) => (
                  <Link key={d.id} href={`/ventures/${id}/deliverables/${d.id}`}>
                    <span>{d.title}</span>
                    <span className="meta">{d.kind}</span>
                  </Link>
                ))}
              </div>
            </details>
          )}
          {access.can("deliverables", "view") && (
            <details className="fold">
              <summary>
                <span style={{ flex: 1 }}>
                  <span className="fold-title">Files and links</span>
                  <span className="fold-sub">What you and others have shared</span>
                </span>
                <span className="fold-count">{fileList.length}</span>
                <Chevron />
              </summary>
              <div className="rows tile-rows">
                {fileList.length === 0 && <div className="small muted">Attach documents or images above, or add links in Files.</div>}
                {fileList.map((f) =>
                  f.kind === "link" && f.url ? (
                    <a key={f.id} href={f.url} target="_blank" rel="noreferrer">
                      <span>{f.name}</span>
                      <span className="meta">Link</span>
                    </a>
                  ) : (
                    <Link key={f.id} href={`/ventures/${id}/files`}>
                      <span>{f.name}</span>
                      <span className="meta">{when(f.created_at)}</span>
                    </Link>
                  ),
                )}
              </div>
            </details>
          )}
          {access.can("approvals", "view") && (
            <details className="fold">
              <summary>
                <span style={{ flex: 1 }}>
                  <span className="fold-title">Decisions</span>
                  <span className="fold-sub">Spending and outside actions</span>
                </span>
                <span className="fold-count">{decList.length}</span>
                <Chevron />
              </summary>
              <div className="rows tile-rows">
                {decList.length === 0 && <div className="small muted">Anything that costs money or reaches outside will be listed here.</div>}
                {decList.map((a) => (
                  <Link key={a.id} href="/approvals">
                    <span>
                      {a.title}
                      <span className="sub">
                        {DECISION[a.status] ?? a.status}
                        {a.est_cost_aud ? ` · ${aud(a.est_cost_aud)}` : ""}
                      </span>
                    </span>
                    <span className="meta">{when(a.created_at)}</span>
                  </Link>
                ))}
              </div>
            </details>
          )}
        </aside>
      </div>
    </>
  );
}
