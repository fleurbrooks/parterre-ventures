import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { DEFAULT_MILESTONES, STAGES, firstName, stageIndex } from "@/lib/journey";
import { renderMarkdown } from "@/lib/markdown";
import { when } from "@/lib/format";
import { dismissSuggestion, exploreSuggestion, postMessage, toggleMilestone } from "@/app/actions";
import { ApprovalCard, type Approval } from "@/components/ApprovalCard";
import { DecisionCard } from "@/components/DecisionCard";
import type { Post } from "@/lib/inbox";
import { AutoRefresh } from "@/components/AutoRefresh";
import { DraftText } from "@/components/Draft";
import { MessageBlocks, type Msg } from "@/components/Message";
import { SubmitButton } from "@/components/SubmitButton";
import { stillNeedsAnswer } from "@/lib/blocks";
import { SpaceCards } from "@/components/SpaceCards";
import { MOODS, currentModule, loadPathway, nextStep } from "@/lib/pathway";

export const maxDuration = 300;

type Task = {
  id: string;
  title: string;
  detail: string | null;
  owner_label: string | null;
  status: string;
  updated_at: string;
  why?: string | null;
  minutes?: number | null;
};
type Milestone = { id: string; stage: string; title: string; done: boolean };

const Tick = ({ size = 16 }: { size?: number }) => (
  <svg className="tick" width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
    <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="1.7" />
  </svg>
);
const Chevron = () => (
  <svg className="chev" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <path d="M4 7l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

/** The first line of a brief, without markdown marks, for a one-line preview. */
const firstLine = (s: string) => s.split("\n").find((l) => l.trim())?.replace(/[*_#>`]/g, "").replace(/^\s*[-+] /, "").trim() ?? "";

const duration = (m?: number | null) => (!m ? null : m < 60 ? `About ${m} minutes` : m < 120 ? "About an hour" : `About ${Math.round(m / 60)} hours`);

/** Four garden beds, filled as far as this stage has come. */
function Beds({ state }: { state: "done" | "now" | "later" }) {
  const fill = (i: number) => (state === "done" ? "var(--accent)" : state === "now" ? (i < 2 ? "var(--accent)" : "var(--bed-mid)") : "var(--bed-soft)");
  return (
    <svg viewBox="0 0 64 40" width="56" height="35" aria-hidden="true">
      <rect x="2" y="2" width="28" height="16" rx="4" fill={fill(0)} />
      <rect x="34" y="2" width="28" height="16" rx="4" fill={fill(1)} />
      <rect x="2" y="22" width="28" height="16" rx="4" fill={fill(2)} />
      <rect x="34" y="22" width="28" height="16" rx="4" fill={fill(3)} />
    </svg>
  );
}

/** A small garden: the picture beside the next step. */
function Garden() {
  return (
    <svg viewBox="0 0 300 240" width="100%" style={{ maxWidth: 300 }} aria-hidden="true">
      <ellipse cx="150" cy="214" rx="124" ry="14" fill="var(--bed-mid)" opacity=".55" />
      <rect x="52" y="150" width="88" height="56" rx="10" fill="var(--bed-mid)" />
      <rect x="160" y="150" width="88" height="56" rx="10" fill="var(--bed-mid)" />
      <circle cx="150" cy="178" r="7" fill="var(--brass)" />
      <path d="M96 150V96" stroke="var(--accent)" strokeWidth="2.4" />
      <path d="M96 118c-22-2-34-16-34-34 20 2 34 15 34 34z" fill="var(--accent)" opacity=".75" />
      <path d="M96 104c18-4 30-18 28-36-18 4-30 18-28 36z" fill="var(--accent)" />
      <path d="M204 150v-38" stroke="var(--accent)" strokeWidth="2.4" />
      <path d="M204 126c-16-2-24-12-24-26 15 2 24 12 24 26z" fill="var(--accent)" opacity=".75" />
      <path d="M204 116c14-3 22-14 20-28-14 3-22 14-20 28z" fill="var(--accent)" />
      <path d="M150 140v-16" stroke="var(--accent)" strokeWidth="2" />
      <path d="M150 128c-8-1-12-6-12-13 8 1 12 6 12 13z" fill="var(--accent)" opacity=".6" />
      <circle cx="60" cy="54" r="4" fill="var(--brass)" />
      <circle cx="238" cy="62" r="5" fill="var(--brass)" />
      <circle cx="220" cy="36" r="3" fill="var(--brass)" />
    </svg>
  );
}

/** The venture's home: one clear next step, the path ahead, and everything else folded until asked for. */
export default async function Home({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile } = await requireProfile();
  const { data: v } = await supabase.from("ventures").select("*").eq("id", id).maybeSingle();
  if (!v) notFound();
  const access = await ventureAccess(supabase, profile, id);
  const canDecide = access.can("approvals", "edit");
  const seeTasks = access.can("tasks", "view");
  const canTick = access.can("tasks", "edit") && v.status !== "archived";
  const canTalk = access.can("conversation", "edit") && v.status !== "archived";

  const loadTasks = async () => {
    const cols = "id,title,detail,owner_label,status,updated_at";
    const q = (c: string) => supabase.from("tasks").select(c).eq("venture_id", id).order("position").order("created_at");
    const res = await q(`${cols},why,minutes`);
    // Before the guided-home update is run there are no why/minutes columns.
    return res.error ? await q(cols) : res;
  };

  const [tasksRes, apprRes, suggRes, delsRes, pmRes, milesRes, userRes, postsRes] = await Promise.all([
    seeTasks ? loadTasks() : Promise.resolve({ data: [] as Task[] }),
    canDecide
      ? supabase.from("approvals").select("*,proposer:proposed_by(full_name,email)").eq("venture_id", id).eq("status", "pending").order("created_at")
      : Promise.resolve({ data: [] as Approval[] }),
    supabase.from("suggestions").select("id,title,detail,status").eq("venture_id", id).neq("status", "dismissed").order("created_at", { ascending: false }).limit(4),
    access.can("deliverables", "view")
      ? supabase.from("deliverables").select("id,title,created_at").eq("venture_id", id).order("created_at", { ascending: false }).limit(8)
      : Promise.resolve({ data: [] as { id: string; title: string; created_at: string }[] }),
    access.can("conversation", "view")
      ? supabase
          .from("messages")
          .select("id,parent_id,author_type,author_id,agent_name,body,blocks,responses,created_at,profiles:author_id(full_name,email)")
          .eq("venture_id", id)
          .eq("author_type", "pm")
          .order("created_at", { ascending: false })
          .limit(8)
      : Promise.resolve({ data: [] as Msg[] }),
    seeTasks
      ? supabase.from("milestones").select("id,stage,title,done").eq("venture_id", id).eq("stage", v.stage ?? "idea").order("position")
      : Promise.resolve({ data: [] as Milestone[] }),
    supabase
      .from("messages")
      .select("parent_id,author_type,created_at")
      .eq("venture_id", id)
      .eq("author_type", "user")
      .order("created_at", { ascending: false })
      .limit(60),
    // Decisions waiting on Fleur (owner only, by row-level security) and progress updates from the team.
    supabase
      .from("studio_posts")
      .select("*")
      .eq("venture_id", id)
      .or("and(kind.eq.decision,status.eq.open),kind.eq.update")
      .order("created_at", { ascending: false })
      .limit(12),
  ]);

  const modules = seeTasks ? await loadPathway(supabase, id) : [];
  const pathwayStatus: string = v.pathway_status ?? "none";
  const moods = MOODS.map((m) => {
    const mod = currentModule(modules, m.kinds);
    return mod ? { ...m, mod, step: nextStep(mod) } : null;
  }).filter((m) => m !== null);

  const pmMsgs = (pmRes.data ?? []) as unknown as Msg[];
  // Questions and tick-boxes from the Project Manager that still need someone.
  // Answered by a tap, a thread reply, or a later message to the PM.
  const userMsgs = (userRes.data ?? []) as { parent_id: string | null; author_type: string; created_at: string }[];
  const openAsks = pmMsgs.filter((m) => stillNeedsAnswer(m, userMsgs));
  const latest = pmMsgs.find((m) => !m.parent_id);

  const tasks = (tasksRes.data ?? []) as unknown as Task[];
  const me = firstName(profile).toLowerCase();
  const mineTask = (t: Task) => !!t.owner_label && t.owner_label.toLowerCase().split(/[\s,/&]+/).includes(me);
  const forMe = tasks.filter((t) => t.status !== "done" && mineTask(t)).sort((a, b) => (a.status === "doing" ? -1 : b.status === "doing" ? 1 : 0));
  const doing = tasks.filter((t) => t.status === "doing" && !mineTask(t));
  const next = tasks.filter((t) => (t.status === "todo" || t.status === "waiting") && !mineTask(t));
  const done = tasks.filter((t) => t.status === "done").sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const approvals = (apprRes.data ?? []) as Approval[];
  // Before the Inbox database update is run this query fails and finds nothing.
  const posts = (postsRes.error ? [] : (postsRes.data ?? [])) as Post[];
  const decisions = profile.is_owner ? posts.filter((p) => p.kind === "decision").reverse() : [];
  const updates = posts.filter((p) => p.kind === "update").slice(0, 4);
  const suggestions = suggRes.data ?? [];
  const dels = delsRes.data ?? [];

  const now = stageIndex(v.stage);
  const stage = STAGES[now];
  // Before the guided-home update is run the milestones query fails and finds none.
  const saved = ("error" in milesRes && milesRes.error ? [] : (milesRes.data ?? [])) as Milestone[];
  const tailored = saved.length > 0;
  const milestones = tailored ? saved : (DEFAULT_MILESTONES[stage.key] ?? []).map((title, i) => ({ id: `d${i}`, stage: stage.key, title, done: false }));
  const reached = milestones.filter((m) => m.done).length;

  const note =
    v.pm_note ??
    v.headline ??
    (v.pm_busy ? "I'm writing the pitch now. It will appear here, with the first steps, in a few minutes." : "I'm ready for the next step. Tell me what's on your mind below.");

  // One clear next step: a question first, then a decision, then a step that is theirs, then what the PM is doing.
  const step = forMe[0];
  const working = doing[0] ?? next[0];
  const doneCount = done.length + dels.length;

  return (
    <>
      <AutoRefresh active={v.pm_busy} />

      <section className="hero" aria-labelledby="nextstep">
        <div className="hero-body">
          <p className="hero-eyebrow">
            <span className={`dot${v.pm_busy ? " live" : ""}`} />
            {openAsks.length || approvals.length || decisions.length || step ? "Your next step" : "Right now"}
          </p>

          {openAsks.length > 0 ? (
            <>
              <h2 id="nextstep" className="hero-title">Answer a quick question from your PM</h2>
              <p className="hero-why">Your answer decides what happens next, so it keeps everything moving. One tap is enough.</p>
              <div className="stack" style={{ gap: 18 }}>
                {openAsks.slice(0, 1).map((m) => (
                  <MessageBlocks key={m.id} m={m} canAnswer={canTalk} ventureId={id} isOwner={profile.is_owner} />
                ))}
              </div>
              {openAsks.length > 1 && (
                <Link href={`/ventures/${id}/conversation`} className="small">
                  {openAsks.length - 1} more {openAsks.length === 2 ? "question" : "questions"} in PM chats
                </Link>
              )}
            </>
          ) : decisions.length > 0 ? (
            <>
              <h2 id="nextstep" className="hero-title">A decision is ready for you</h2>
              <p className="hero-why">The team has done the groundwork and recommends an answer. Everything else keeps moving meanwhile.</p>
              <DecisionCard p={decisions[0]} showVenture={false} />
              {decisions.length + approvals.length > 1 && (
                <Link href="/inbox" className="small">
                  {decisions.length + approvals.length - 1} more in your Inbox
                </Link>
              )}
            </>
          ) : approvals.length > 0 ? (
            <>
              <h2 id="nextstep" className="hero-title">A decision is ready for you</h2>
              <p className="hero-why">Your PM has prepared this and explained the cost and what happens next.</p>
              <ApprovalCard a={approvals[0]} canDecide />
              {approvals.length > 1 && (
                <Link href="/approvals" className="small">
                  {approvals.length - 1} more ready for you
                </Link>
              )}
            </>
          ) : step ? (
            <>
              <h2 id="nextstep" className="hero-title">{step.title}</h2>
              <p className="hero-why">{step.why ?? (step.detail ? firstLine(step.detail) : "Your PM has set this up so you can do it in one sitting.")}</p>
              <div className="hero-facts">
                {duration(step.minutes) && (
                  <span>
                    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
                      <path d="M8 4.5V8l2.5 1.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
                    </svg>
                    {duration(step.minutes)}
                  </span>
                )}
                <span>
                  <Tick /> Your PM is with you the whole way
                </span>
              </div>
              <div className="row" style={{ gap: 12 }}>
                <Link href={`/ventures/${id}/work/${step.id}`} className="btn big">
                  Start this step
                </Link>
                {canTalk && (
                  <a href="#talk" className="btn outline big">
                    Ask your PM about it
                  </a>
                )}
              </div>
              {forMe.length > 1 && <p className="small muted">Then {forMe.length - 1} more for you, one at a time.</p>}
            </>
          ) : working ? (
            <>
              <h2 id="nextstep" className="hero-title">Your PM is working on: {working.title}</h2>
              <p className="hero-why">
                Nothing needs you this minute. {working.why ?? "You'll see it here the moment there is something to look at."} Add a thought any time and it shapes the work.
              </p>
              <div className="row" style={{ gap: 12 }}>
                <Link href={`/ventures/${id}/work/${working.id}`} className="btn big">
                  See this step
                </Link>
                {canTalk && (
                  <a href="#talk" className="btn outline big">
                    Add your thoughts
                  </a>
                )}
              </div>
            </>
          ) : (
            <>
              <h2 id="nextstep" className="hero-title">Your PM is setting out the first steps</h2>
              <p className="hero-why">They will appear here in a few minutes. While you wait, tell your PM anything you already know.</p>
              {canTalk && (
                <div>
                  <a href="#talk" className="btn big">
                    Tell your PM
                  </a>
                </div>
              )}
            </>
          )}
        </div>
        <div className="hero-art">
          <Garden />
        </div>
      </section>

      {moods.length > 0 && (
        <section className="stack no-print" style={{ gap: 12 }} aria-labelledby="mood">
          <h2 id="mood" className="eyebrow">Where would you like to work today?</h2>
          <div className="moods">
            {moods.map((m) => (
              <Link key={m.key} className="mood" href={`/ventures/${id}/pathway/${m.mod.id}`}>
                {m.label}
                <span>
                  {m.mod.title}
                  {m.step ? `: ${m.step.title}` : ""}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {modules.length === 0 && canTick && pathwayStatus !== "drafting" && (
        <section className="card wash no-print" aria-labelledby="planit">
          <h2 id="planit" className="h-serif" style={{ fontSize: 24 }}>
            {pathwayStatus === "proposed" ? "Your pathway is ready to look over" : "Plan your pathway"}
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            {pathwayStatus === "proposed"
              ? "Your PM has mapped out the parts of this venture and the small steps in each. Have a look, change anything, then use it."
              : "Eight quick questions, about five minutes. Your PM then maps out the parts of this venture and the small steps in each, so you always know what's next and can jump to the part you feel like."}
          </p>
          <div>
            <Link className="btn big" href={`/ventures/${id}/plan`}>
              {pathwayStatus === "proposed" ? "Look over the plan" : "Answer the questions"}
            </Link>
          </div>
        </section>
      )}

      <section className="stack" style={{ gap: 18 }} aria-labelledby="path">
        <div className="spread" style={{ alignItems: "baseline" }}>
          <h2 id="path" className="h-serif">Your path</h2>
          <p className="small muted" style={{ margin: 0 }}>
            Stage {now + 1} of {STAGES.length} · {reached} of {milestones.length} milestones in this stage
          </p>
        </div>
        <ol className="path" aria-label={`Journey: ${stage.label}, stage ${now + 1} of ${STAGES.length}`}>
          {STAGES.map((s, i) => {
            const state = i < now ? "done" : i === now ? "now" : "later";
            return (
              <li key={s.key} className={`bed ${state}`} aria-current={i === now ? "step" : undefined}>
                <Beds state={state} />
                <span className="bed-tag">{state === "done" ? "Done" : state === "now" ? "You are here" : "Later"}</span>
                <span className="bed-name">{s.label}</span>
                <span className="bed-meaning">{s.meaning}</span>
              </li>
            );
          })}
        </ol>
        <details className="fold" open>
          <summary>
            <span style={{ flex: 1 }}>
              <span className="fold-title">What finishing {stage.label} looks like</span>
              <span className="fold-sub">{stage.goal}</span>
            </span>
            <span className="fold-count">
              {reached} of {milestones.length}
            </span>
            <Chevron />
          </summary>
          <div className="fold-body">
            <div className="milestones">
              {milestones.map((m) =>
                tailored && canTick ? (
                  <form key={m.id} action={toggleMilestone.bind(null, id, m.id, !m.done)}>
                    <button className={`milestone${m.done ? " on" : ""}`} aria-pressed={m.done}>
                      <span className="ring">{m.done && <Tick size={13} />}</span>
                      <span>{m.title}</span>
                    </button>
                  </form>
                ) : (
                  <div key={m.id} className={`milestone${m.done ? " on" : ""}`}>
                    <span className="ring">{m.done && <Tick size={13} />}</span>
                    <span>{m.title}</span>
                  </div>
                ),
              )}
            </div>
            {!tailored && <p className="small muted" style={{ marginTop: 12 }}>Your PM will shape these around {v.name}.</p>}
          </div>
        </details>
      </section>

      <section className="stack" style={{ gap: 12 }} aria-labelledby="update">
        <h2 id="update" className="eyebrow">From your Project Manager</h2>
        <p className="note" style={{ maxWidth: 820 }}>{note}</p>
        {latest && (
          <details className="peek">
            <summary>
              Read the full update <Chevron />
            </summary>
            <div className="prose" style={{ marginTop: 12, maxWidth: 780 }} dangerouslySetInnerHTML={{ __html: renderMarkdown(latest.body ?? "") }} />
            <Link href={`/ventures/${id}/conversation`} className="small" style={{ display: "inline-block", marginTop: 12 }}>
              Reply in PM chats
            </Link>
          </details>
        )}
        {updates.length > 0 && (
          <div className="rows" aria-label="Latest updates">
            {updates.map((u) => (
              <div key={u.id}>
                <span className="swatch" />
                <span>
                  {u.title}
                  {u.body && <span className="sub prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(u.body) }} />}
                </span>
                <span className="meta">{when(u.created_at)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {seeTasks && (
        <section className="tiles" aria-label="Progress">
          <details className="fold tile">
            <summary>
              <span className="tile-head">
                <span className={`dot${v.pm_busy ? " live" : ""}`} /> Your PM is working on <Chevron />
              </span>
              <span className="tile-count">{doing.length + (v.pm_busy && doing.length === 0 ? 1 : 0)}</span>
              <span className="tile-lead">{doing[0]?.title ?? (v.pm_busy ? "Thinking through your latest update" : "The next step starts on its own")}</span>
            </summary>
            <div className="rows tile-rows">
              {doing.length === 0 && <div className="muted small">The next step below starts as soon as this one is done.</div>}
              {doing.map((t) => (
                <Link key={t.id} href={`/ventures/${id}/work/${t.id}`}>
                  <span>{t.title}</span>
                  <span className="meta">{t.owner_label ?? "Project Manager"}</span>
                </Link>
              ))}
            </div>
          </details>

          <details className="fold tile">
            <summary>
              <span className="tile-head">
                <span className="dot quiet" /> Coming up <Chevron />
              </span>
              <span className="tile-count">{next.length}</span>
              <span className="tile-lead">{next.length ? "Starts on its own as each step finishes" : "Your PM adds the next steps as work finishes"}</span>
            </summary>
            <div className="rows tile-rows">
              {next.slice(0, 6).map((t, i) => (
                <Link key={t.id} href={`/ventures/${id}/work/${t.id}`}>
                  <span>{t.title}</span>
                  <span className="meta">{i === 0 ? "Next" : "Soon"}</span>
                </Link>
              ))}
              {next.length > 6 && (
                <Link href={`/ventures/${id}/work`}>
                  <span>See all work</span>
                </Link>
              )}
            </div>
          </details>

          <details className="fold tile">
            <summary>
              <span className="tile-head">
                <span className="dot brass" /> Done so far <Chevron />
              </span>
              <span className="tile-count">{doneCount}</span>
              <span className="tile-lead">{doneCount ? `Latest: ${dels[0]?.title ?? done[0]?.title}` : "Your first wins will collect here"}</span>
            </summary>
            <div className="rows tile-rows">
              {dels.map((d) => (
                <Link key={d.id} href={`/ventures/${id}/deliverables/${d.id}`}>
                  <span>{d.title}</span>
                  <span className="meta">Read</span>
                </Link>
              ))}
              {done.slice(0, 6).map((t) => (
                <Link key={t.id} href={`/ventures/${id}/work/${t.id}`}>
                  <span>{t.title}</span>
                  <Tick />
                </Link>
              ))}
            </div>
          </details>
        </section>
      )}

      <SpaceCards supabase={supabase} ventureId={id} money={access.can("money", "view")} marketing={access.can("marketing", "view")} />

      {suggestions.length > 0 && (
        <details className="fold wash">
          <summary>
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" style={{ color: "var(--accent)", flex: "none" }}>
              <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6" stroke="currentColor" strokeWidth="1.6" fill="none" />
            </svg>
            <span style={{ flex: 1 }}>
              <span className="fold-title">Ideas to explore</span>
              <span className="fold-sub">
                {suggestions.length} {suggestions.length === 1 ? "idea" : "ideas"} from your PM, for when you are curious
              </span>
            </span>
            <Chevron />
          </summary>
          <div className="fold-body ideas">
            {suggestions.map((g) => (
              <div key={g.id} className="idea">
                <p className="idea-title">{g.title}</p>
                {g.detail && <p className="small muted" style={{ margin: 0 }}>{g.detail}</p>}
                {g.status === "exploring" ? (
                  <p className="small" style={{ color: "var(--accent)", margin: 0 }}>Being explored</p>
                ) : (
                  canTalk && (
                    <form className="row" style={{ gap: 4 }}>
                      <button className="btn quiet" style={{ paddingLeft: 0 }} formAction={exploreSuggestion.bind(null, g.id)}>
                        Explore this
                      </button>
                      <button className="btn quiet" style={{ color: "var(--muted)" }} formAction={dismissSuggestion.bind(null, g.id)}>
                        Not now
                      </button>
                    </form>
                  )
                )}
              </div>
            ))}
          </div>
        </details>
      )}

      {canTalk && (
        <section id="talk" className="talk no-print" aria-labelledby="talkh">
          <h2 id="talkh" className="h-serif">Tell your PM anything</h2>
          <form action={postMessage.bind(null, id)} className="stack" style={{ gap: 14 }}>
            <label htmlFor="talk-body" style={{ color: "var(--muted)", fontWeight: 400 }}>
              A question, an idea, or a long brief. Paste as much as you like; it is kept on this device until it sends.
            </label>
            <DraftText id="talk-body" draftKey={`msg-${id}`} name="body" required rows={5} placeholder="For example: here is everything I know about my customer…" />
            <div className="row" style={{ gap: 16 }}>
              <SubmitButton pending="Sending…" className="btn big">
                Send to your PM
              </SubmitButton>
              <span className="small muted">You&apos;ll see it arrive in PM chats, and the reply appears there, usually within two minutes.</span>
            </div>
          </form>
        </section>
      )}
    </>
  );
}
