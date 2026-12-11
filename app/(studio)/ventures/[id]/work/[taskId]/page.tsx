import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { isAsk, parseBlocks, stillNeedsAnswer } from "@/lib/blocks";
import { createAdminClient } from "@/lib/supabase/admin";
import { ventureAccess } from "@/lib/access";
import { when } from "@/lib/format";
import { renderMarkdown } from "@/lib/markdown";
import { commentOnTask, setTaskStatus, updateTask } from "@/app/actions";
import { AutoRefresh } from "@/components/AutoRefresh";
import { MessageCard, type Msg } from "@/components/Message";
import { SubmitButton } from "@/components/SubmitButton";
import { DraftText, SentConfirmed } from "@/components/Draft";

export const maxDuration = 300;

type Task = { id: string; title: string; detail: string | null; status: string; owner_label: string | null; created_at: string; updated_at: string };

const STEPS: { status: string; label: string }[] = [
  { status: "todo", label: "Up next" },
  { status: "doing", label: "Working now" },
  { status: "done", label: "Done" },
];
const norm = (s: string) => (s === "waiting" ? "todo" : s);

/** One step of work: its brief, where it stands, and a discussion with the Project Manager. */
export default async function Step({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; taskId: string }>;
  searchParams: Promise<{ sent?: string; problem?: string }>;
}) {
  const { id, taskId } = await params;
  const { sent, problem } = await searchParams;
  const { supabase, profile } = await requireProfile();
  const access = await ventureAccess(supabase, profile, id);
  if (!access.can("tasks", "view")) notFound();

  const [{ data: v }, { data: t }, { data: others }, msgs] = await Promise.all([
    supabase.from("ventures").select("id,status,pm_busy").eq("id", id).maybeSingle(),
    supabase.from("tasks").select("*").eq("id", taskId).eq("venture_id", id).maybeSingle(),
    supabase.from("tasks").select("id,title,status,owner_label").eq("venture_id", id).neq("status", "done").neq("id", taskId).order("position").order("created_at").limit(6),
    access.can("conversation", "view")
      ? createAdminClient()
          .from("messages")
          .select("id,parent_id,author_type,author_id,agent_name,body,blocks,responses,created_at,profiles:author_id(full_name,email)")
          .eq("task_id", taskId)
          .order("created_at")
          .limit(200)
      : Promise.resolve({ data: [] as Msg[] }),
  ]);
  if (!v || !t) notFound();
  const task = t as Task;
  const canEdit = access.can("tasks", "edit") && v.status !== "archived";
  const canTalk = access.can("conversation", "edit") && v.status !== "archived";

  const all = (msgs.data ?? []) as unknown as Msg[];
  const ids = new Set(all.map((m) => m.id));
  const replies = new Map<string, Msg[]>();
  for (const m of all) if (m.parent_id && ids.has(m.parent_id)) replies.set(m.parent_id, [...(replies.get(m.parent_id) ?? []), m]);
  const top = all.filter((m) => !m.parent_id || !ids.has(m.parent_id));
  const current = norm(task.status);
  // Same markers as the main conversation: the PM's latest open question, older open ones, answered ones, and the newest message.
  const asks = [...top].reverse().filter((m) => m.author_type === "pm" && stillNeedsAnswer(m, all));
  const newestId = top.length ? top[top.length - 1].id : null;
  const tagFor = (m: Msg): { label: string; tone?: "accent" | "quiet" } | undefined => {
    if (asks[0] && m.id === asks[0].id) return { label: "Waiting on you" };
    if (asks.some((a) => a.id === m.id)) return { label: "Earlier question", tone: "quiet" };
    if (parseBlocks(m.blocks).some(isAsk)) return { label: "Answered", tone: "quiet" };
    if (m.id === newestId) return { label: "Newest" };
    return undefined;
  };
  // The Project Manager is busy and the last word here is a person's, so a reply is on its way.
  const awaiting = (v.pm_busy || !!sent) && all.length > 0 && all[all.length - 1].author_type === "user";

  return (
    <>
      <AutoRefresh active={awaiting} ms={2500} />
      <div className="two">
        <div className="stack" style={{ gap: 32 }}>
          <div className="stack" style={{ gap: 14 }}>
            <Link href={`/ventures/${id}/work`} className="small no-print" style={{ color: "var(--muted)" }}>
              ← All work
            </Link>
            <p className="eyebrow">
              {STEPS.find((s) => s.status === current)?.label} · {task.owner_label ?? "Project Manager"}
            </p>
            <h1 style={{ fontSize: "clamp(30px, 3.6vw, 40px)", lineHeight: 1.15 }}>{task.title}</h1>
          </div>

          <form className="steps no-print" aria-label="Where this stands">
            {STEPS.map((s) => (
              <button
                key={s.status}
                className={`step${current === s.status ? " on" : ""}`}
                aria-pressed={current === s.status}
                disabled={!canEdit || current === s.status}
                formAction={setTaskStatus.bind(null, id, task.id, s.status)}
              >
                {s.label}
              </button>
            ))}
          </form>

          <section className="stack" style={{ gap: 12 }} aria-labelledby="brief">
            <h2 id="brief" className="section-title">The brief</h2>
            {task.detail ? (
              <div className="prose" style={{ fontSize: 16.5 }} dangerouslySetInnerHTML={{ __html: renderMarkdown(task.detail) }} />
            ) : (
              <p className="muted">Share what good looks like below and the Project Manager will write it up here.</p>
            )}
            {canEdit && (
              <details className="edit-step no-print">
                <summary className="small">Edit this step</summary>
                <form action={updateTask.bind(null, id, task.id)} className="stack" style={{ marginTop: 14 }}>
                  <label>
                    Title
                    <input name="title" required defaultValue={task.title} />
                  </label>
                  <label>
                    The brief
                    <textarea name="detail" rows={6} defaultValue={task.detail ?? ""} placeholder="What done looks like" />
                  </label>
                  <label>
                    Who
                    <input name="owner_label" defaultValue={task.owner_label ?? ""} placeholder="Project Manager" />
                  </label>
                  <div>
                    <SubmitButton pending="Saving…">Save</SubmitButton>
                  </div>
                </form>
              </details>
            )}
          </section>

          {access.can("conversation", "view") && (
            <section className="stack" style={{ gap: 16 }} aria-labelledby="discussion">
              <div className="stack" style={{ gap: 2 }}>
                <h2 id="discussion" className="section-title">Discussion</h2>
                <p className="small muted" style={{ margin: 0 }}>Newest at the top. Replies to a message sit underneath it.</p>
              </div>
              {sent && (
                <div id="sent" className="card sent-note" role="status">
                  <SentConfirmed draftKeys={[`step-${task.id}`]} />
                  <p className="eyebrow">Sent to your Project Manager</p>
                  <p style={{ margin: 0 }}>
                    {awaiting
                      ? "It's saved at the top of the discussion below. The reply will appear above it, marked Newest, usually within a couple of minutes. You can leave this page; the work carries on."
                      : "Your Project Manager has replied. It's at the top of the discussion below, marked Newest."}
                  </p>
                </div>
              )}
              {problem && (
                <div id="sent" className="card problem-note" role="alert">
                  <p className="eyebrow">Not sent yet</p>
                  <p style={{ margin: 0 }}>That didn&apos;t go through, but your text is still in the box. Press Send again in a moment.</p>
                </div>
              )}
              {canTalk && (
                <form action={commentOnTask.bind(null, id, task.id)} className="stack no-print" style={{ maxWidth: 780 }}>
                  <label>
                    Add to the discussion
                    <DraftText draftKey={`step-${task.id}`} name="body" required rows={3} placeholder="Feedback, a question, or a change you'd like" />
                  </label>
                  <div>
                    <SubmitButton pending="Sending…">Send</SubmitButton>
                  </div>
                </form>
              )}
              {awaiting && !sent && (
                <p className="row small muted" style={{ gap: 10, margin: 0 }}>
                  <span className="dot live" /> Your Project Manager is writing a reply.
                </p>
              )}
              <div className="messages">
                {top.length === 0 && (
                  <p className="muted">Comments, feedback and questions about this step go here. Your Project Manager replies and updates the step.</p>
                )}
                {[...top].reverse().map((m) => (
                  <MessageCard
                    key={m.id}
                    m={m}
                    replies={replies.get(m.id) ?? []}
                    meId={profile.id}
                    ventureId={id}
                    canAnswer={canTalk}
                    isOwner={profile.is_owner}
                    tag={tagFor(m)}
                  />
                ))}
              </div>
            </section>
          )}
        </div>

        <aside className="stack" style={{ gap: 32 }}>
          <section className="stack" style={{ gap: 0 }}>
            <h2 className="section-title">About this step</h2>
            <div className="rows small">
              <div>
                <span>Who</span>
                <span className="meta">{task.owner_label ?? "Project Manager"}</span>
              </div>
              <div>
                <span>Added</span>
                <span className="meta">{when(task.created_at)}</span>
              </div>
              <div>
                <span>Last change</span>
                <span className="meta">{when(task.updated_at)}</span>
              </div>
            </div>
          </section>

          {!!others?.length && (
            <section className="stack" style={{ gap: 0 }}>
              <h2 className="section-title">Also in progress</h2>
              <div className="rows">
                {others.map((o) => (
                  <Link key={o.id} href={`/ventures/${id}/work/${o.id}`}>
                    <span className={`dot${o.status === "doing" ? "" : " quiet"}`} />
                    <span>{o.title}</span>
                    <span className="meta">{o.owner_label ?? ""}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
