import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { firstName } from "@/lib/journey";
import { dismissSuggestion, exploreSuggestion, postMessage } from "@/app/actions";
import { ApprovalCard, type Approval } from "@/components/ApprovalCard";
import { AutoRefresh } from "@/components/AutoRefresh";
import { StageBar } from "@/components/StageBar";
import { DraftText } from "@/components/Draft";
import { MessageBlocks, type Msg } from "@/components/Message";
import { parseBlocks, type Responses } from "@/lib/blocks";

export const maxDuration = 300;

type Task = { id: string; title: string; detail: string | null; owner_label: string | null; status: string; updated_at: string };

const Tick = () => (
  <svg className="tick" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

/** The first line of a brief, without markdown marks, for a one-line preview. */
const firstLine = (s: string) => s.split("\n").find((l) => l.trim())?.replace(/[*_#>`]/g, "").replace(/^\s*[-+] /, "").trim() ?? "";

/** The venture's home: a guided journey led by its Project Manager. */
export default async function Journey({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile } = await requireProfile();
  const { data: v } = await supabase.from("ventures").select("*").eq("id", id).maybeSingle();
  if (!v) notFound();
  const access = await ventureAccess(supabase, profile, id);
  const canDecide = access.can("approvals", "edit");
  const seeTasks = access.can("tasks", "view");
  const canTalk = access.can("conversation", "edit") && v.status !== "archived";

  const [tasksRes, apprRes, suggRes, delsRes, asksRes] = await Promise.all([
    seeTasks
      ? supabase.from("tasks").select("id,title,detail,owner_label,status,updated_at").eq("venture_id", id).order("position").order("created_at")
      : Promise.resolve({ data: [] as Task[] }),
    canDecide
      ? supabase.from("approvals").select("*,proposer:proposed_by(full_name,email)").eq("venture_id", id).eq("status", "pending").order("created_at")
      : Promise.resolve({ data: [] as Approval[] }),
    supabase.from("suggestions").select("id,title,detail,status").eq("venture_id", id).neq("status", "dismissed").order("created_at", { ascending: false }).limit(4),
    access.can("deliverables", "view")
      ? supabase.from("deliverables").select("id,title,created_at").eq("venture_id", id).order("created_at", { ascending: false }).limit(4)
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
  ]);
  // Questions and tick-boxes from the Project Manager that still need someone.
  const openAsks = ((asksRes.data ?? []) as unknown as Msg[]).filter((m) => {
    const r = (m.responses ?? {}) as Responses;
    return parseBlocks(m.blocks).some((b) =>
      b.type === "choice" ? !r[b.id]?.chose : (r[b.id]?.checked?.length ?? 0) < b.items.length,
    );
  });

  const tasks = (tasksRes.data ?? []) as Task[];
  const me = firstName(profile).toLowerCase();
  const mineTask = (t: Task) => !!t.owner_label && t.owner_label.toLowerCase().split(/[\s,/&]+/).includes(me);
  const doing = tasks.filter((t) => t.status === "doing" && !mineTask(t));
  const next = tasks.filter((t) => (t.status === "todo" || t.status === "waiting") && !mineTask(t)).slice(0, 4);
  const done = tasks.filter((t) => t.status === "done").sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 5);
  const forMe = tasks.filter((t) => t.status !== "done" && mineTask(t));
  const approvals = (apprRes.data ?? []) as Approval[];
  const suggestions = suggRes.data ?? [];
  const dels = delsRes.data ?? [];

  const note =
    v.pm_note ??
    v.headline ??
    (v.pm_busy ? "I'm writing the pitch now. It will appear here, with the first steps, in a few minutes." : "I'm ready for the next step. Tell me what's on your mind below.");

  return (
    <>
      <AutoRefresh active={v.pm_busy} />
      <StageBar stage={v.stage} />

      <div className="two">
        <div className="stack" style={{ gap: 36 }}>
          <section className="stack" style={{ gap: 12 }} aria-label="From your Project Manager">
            <p className="eyebrow">From your Project Manager</p>
            <p className="note">{note}</p>
          </section>

          {openAsks.length > 0 && (
            <section className="card ask" aria-labelledby="over">
              <h2 id="over" className="eyebrow">Over to you</h2>
              {openAsks.map((m) => (
                <MessageBlocks key={m.id} m={m} canAnswer={canTalk} />
              ))}
              <Link href={`/ventures/${id}/conversation`} className="small">
                Read the full update or reply in the thread
              </Link>
            </section>
          )}

          <section className="stack" style={{ gap: 0 }} aria-labelledby="now">
            <h2 id="now" className="section-title">Working now</h2>
            <div className="rows">
              {v.pm_busy && (
                <div>
                  <span className="dot live" />
                  <span>The Project Manager is on it</span>
                  <span className="meta">now</span>
                </div>
              )}
              {doing.map((t) => (
                <Link key={t.id} href={`/ventures/${id}/work/${t.id}`}>
                  <span className={`dot${v.pm_busy ? " live" : ""}`} />
                  <span>
                    {t.title}
                    {t.detail && <span className="sub">{firstLine(t.detail)}</span>}
                  </span>
                  <span className="meta">{t.owner_label ?? "Project Manager"}</span>
                </Link>
              ))}
              {!v.pm_busy && doing.length === 0 && (
                <div>
                  <span className="dot quiet" />
                  <span className="muted">The next piece of work starts as soon as you reply or approve.</span>
                </div>
              )}
            </div>
          </section>

          {(approvals.length > 0 || forMe.length > 0) && (
            <section className="stack" style={{ gap: 14 }} aria-label="For you">
              {approvals.slice(0, 1).map((a) => (
                <ApprovalCard key={a.id} a={a} canDecide />
              ))}
              {approvals.length > 1 && (
                <Link href="/approvals" className="small">
                  {approvals.length - 1} more ready for you
                </Link>
              )}
              {forMe.length > 0 && (
                <div className="card ask">
                  <p className="eyebrow">For you{approvals.length ? "" : " today"}</p>
                  <div className="rows">
                    {forMe.map((t) => (
                      <Link key={t.id} href={`/ventures/${id}/work/${t.id}`}>
                        <span className="dot quiet" />
                        <span>
                          {t.title}
                          {t.detail && <span className="sub">{firstLine(t.detail)}</span>}
                        </span>
                        <span className="meta" aria-hidden="true">Open →</span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>

        <aside className="stack" style={{ gap: 36 }}>
          {next.length > 0 && (
            <section className="stack" style={{ gap: 0 }} aria-labelledby="next">
              <h2 id="next" className="section-title">Next, starting automatically</h2>
              <div className="rows">
                {next.map((t, i) => (
                  <Link key={t.id} href={`/ventures/${id}/work/${t.id}`}>
                    <span className="muted small" style={{ width: 16 }}>{i + 1}</span>
                    <span>{t.title}</span>
                    <span className="meta">{t.owner_label ?? ""}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {(done.length > 0 || dels.length > 0) && (
            <section className="stack" style={{ gap: 0 }} aria-labelledby="done">
              <h2 id="done" className="section-title">Done</h2>
              <div className="rows">
                {dels.map((d) => (
                  <Link key={d.id} href={`/ventures/${id}/deliverables/${d.id}`}>
                    <Tick />
                    <span>{d.title}</span>
                    <span className="meta">Read</span>
                  </Link>
                ))}
                {done.map((t) => (
                  <Link key={t.id} href={`/ventures/${id}/work/${t.id}`}>
                    <Tick />
                    <span>{t.title}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {suggestions.length > 0 && (
            <section className="card wash" aria-labelledby="explore">
              <h2 id="explore" className="eyebrow">Worth exploring</h2>
              <div className="stack" style={{ gap: 18 }}>
                {suggestions.map((g) => (
                  <div key={g.id} className="stack" style={{ gap: 6 }}>
                    <p className="note" style={{ fontSize: 22 }}>{g.title}</p>
                    {g.detail && <p className="small muted">{g.detail}</p>}
                    {g.status === "exploring" ? (
                      <p className="small" style={{ color: "var(--accent)" }}>Being explored</p>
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
            </section>
          )}
        </aside>
      </div>

      {canTalk && (
        <div className="composer-wrap no-print">
          <form action={postMessage.bind(null, id)} className="composer">
            <DraftText draftKey={`msg-${id}`} multiline={false} name="body" required placeholder="Message your Project Manager" aria-label="Message your Project Manager" autoComplete="off" />
            <button className="btn">Send</button>
          </form>
        </div>
      )}
    </>
  );
}
