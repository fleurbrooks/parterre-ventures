import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { STATUS_LABEL, usd, when } from "@/lib/format";
import { postMessage, proposeAction, setTaskStatus, setVentureStatus } from "@/app/actions";
import { ApprovalCard, type Approval } from "@/components/ApprovalCard";
import { AutoRefresh } from "@/components/AutoRefresh";
import { SubmitButton } from "@/components/SubmitButton";

export const maxDuration = 300;

function monthStart() {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}

export default async function VenturePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile } = await requireProfile();
  const { data: v } = await supabase.from("ventures").select("*").eq("id", id).maybeSingle();
  if (!v) notFound();
  const access = await ventureAccess(supabase, profile, id);

  const [msgs, tasks, dels, appr, usage, activity] = await Promise.all([
    access.can("conversation", "view")
      ? supabase
          .from("messages")
          .select("id,author_type,author_id,agent_name,body,created_at,profiles:author_id(full_name,email)")
          .eq("venture_id", id)
          .order("created_at", { ascending: false })
          .limit(60)
      : Promise.resolve({ data: [] }),
    access.can("tasks", "view")
      ? supabase.from("tasks").select("*").eq("venture_id", id).order("created_at")
      : Promise.resolve({ data: [] }),
    access.can("deliverables", "view")
      ? supabase.from("deliverables").select("id,title,kind,created_at").eq("venture_id", id).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    access.can("approvals", "view")
      ? supabase
          .from("approvals")
          .select("*,proposer:proposed_by(full_name,email)")
          .eq("venture_id", id)
          .eq("status", "pending")
          .order("created_at")
      : Promise.resolve({ data: [] }),
    access.can("costs", "view")
      ? supabase.from("ai_usage").select("cost_usd").eq("venture_id", id).gte("created_at", monthStart())
      : Promise.resolve({ data: null }),
    supabase.from("activity").select("actor_label,action,created_at").eq("venture_id", id).order("created_at", { ascending: false }).limit(8),
  ]);

  type Msg = { id: string; author_type: string; author_id: string | null; agent_name: string | null; body: string; created_at: string; profiles: { full_name: string | null; email: string } | null };
  const messages = ((msgs.data ?? []) as unknown as Msg[]).reverse();
  const openTasks = (tasks.data ?? []).filter((t: { status: string }) => t.status !== "done");
  const doneTasks = (tasks.data ?? []).filter((t: { status: string }) => t.status === "done");
  const spend = usage.data ? usage.data.reduce((s: number, r: { cost_usd: number }) => s + Number(r.cost_usd), 0) : null;

  return (
    <>
      <AutoRefresh active={v.pm_busy} />
      <div className="spread">
        <div className="stack" style={{ gap: 4 }}>
          <p className="eyebrow">
            {STATUS_LABEL[v.status]}
            {v.pm_busy && " · Project Manager working"}
          </p>
          <h1>{v.name}</h1>
          {v.one_liner && <p className="muted">{v.one_liner}</p>}
        </div>
        {access.isOwner && (
          <form className="row no-print">
            {v.status === "paused" ? (
              <button className="btn ghost" formAction={setVentureStatus.bind(null, id, "active")}>Resume</button>
            ) : (
              <button className="btn ghost" formAction={setVentureStatus.bind(null, id, "paused")}>Pause (stops AI spend)</button>
            )}
            <button className="btn ghost" formAction={setVentureStatus.bind(null, id, "archived")}>Archive</button>
          </form>
        )}
      </div>

      <div className="card wash">
        <p className="eyebrow">What matters now</p>
        <h2>{v.headline ?? (v.pm_busy ? "The Project Manager is working on the pitch." : "Nothing needs you right now.")}</h2>
      </div>

      {!!appr.data?.length && (
        <div className="stack">
          {(appr.data as Approval[]).map((a) => (
            <ApprovalCard key={a.id} a={a} isOwner={access.isOwner} />
          ))}
        </div>
      )}

      <div className="two">
        <section className="stack" aria-labelledby="conv">
          <h2 id="conv">Conversation</h2>
          {access.can("conversation", "view") ? (
            <>
              <div className="thread">
                {messages.length === 0 && <p className="muted">No messages yet.</p>}
                {messages.map((m) => {
                  const mine = m.author_id === profile.id && m.author_type === "user";
                  const who =
                    m.author_type === "user"
                      ? (m.profiles?.full_name ?? m.profiles?.email ?? "Someone")
                      : m.author_type === "system"
                        ? "Studio"
                        : `${m.agent_name ?? "Project Manager"} (AI)`;
                  return (
                    <div key={m.id} className={`msg${mine ? " mine" : ""}${m.author_type === "system" ? " system" : ""}`}>
                      <span className="who">
                        {who} · {when(m.created_at)}
                      </span>
                      <div className="bubble">{m.body}</div>
                    </div>
                  );
                })}
                {v.pm_busy && <p className="muted small">The Project Manager is working…</p>}
              </div>
              {access.can("conversation", "edit") && v.status !== "archived" && (
                <form action={postMessage.bind(null, id)} className="stack no-print">
                  <label>
                    Message the Project Manager
                    <textarea name="body" required rows={3} placeholder="Ask a question, give direction, or request a change" />
                  </label>
                  <div>
                    <SubmitButton pending="Sending…">Send</SubmitButton>
                  </div>
                </form>
              )}
            </>
          ) : (
            <p className="muted">You don&apos;t have access to the conversation in this venture.</p>
          )}
        </section>

        <aside className="stack">
          {access.can("tasks", "view") && (
            <section className="card">
              <h3>Tasks</h3>
              <div className="list">
                {openTasks.length === 0 && <p className="muted small">No open tasks.</p>}
                {openTasks.map((t: { id: string; title: string; status: string; owner_label: string | null }) => (
                  <div key={t.id}>
                    <div>
                      <p>{t.title}</p>
                      <p className="small muted">
                        {t.owner_label ?? "Unassigned"} · {t.status}
                      </p>
                    </div>
                    {access.can("tasks", "edit") && (
                      <form>
                        <button className="btn ghost" style={{ minHeight: 36, padding: "6px 10px", fontSize: 13 }} formAction={setTaskStatus.bind(null, id, t.id, "done")}>
                          Done
                        </button>
                      </form>
                    )}
                  </div>
                ))}
              </div>
              {doneTasks.length > 0 && <p className="small muted">{doneTasks.length} done</p>}
            </section>
          )}

          {access.can("deliverables", "view") && (
            <section className="card">
              <h3>Deliverables</h3>
              <div className="list">
                {(dels.data ?? []).length === 0 && <p className="muted small">None yet.</p>}
                {(dels.data ?? []).map((d: { id: string; title: string; kind: string; created_at: string }) => (
                  <Link key={d.id} href={`/ventures/${id}/deliverables/${d.id}`}>
                    <span>{d.title}</span>
                    <span className="small muted">{d.kind}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {access.can("approvals", "propose") && v.status !== "archived" && (
            <details className="card no-print">
              <summary style={{ cursor: "pointer", fontWeight: 600 }}>Propose something for approval</summary>
              <form action={proposeAction.bind(null, id)} className="stack" style={{ marginTop: 12 }}>
                <label>
                  What
                  <input name="title" required placeholder="Order samples from two suppliers" />
                </label>
                <label>
                  Details
                  <textarea name="detail" rows={3} />
                </label>
                <label>
                  Estimated cost (AUD)
                  <input name="cost" type="number" min="0" step="1" inputMode="numeric" />
                </label>
                <label>
                  What it unlocks
                  <input name="consequences" />
                </label>
                <div>
                  <SubmitButton>Send to Fleur</SubmitButton>
                </div>
              </form>
            </details>
          )}

          {spend !== null && (
            <section className="card">
              <h3>AI cost this month</h3>
              <div className={`bar${spend >= Number(v.monthly_ai_cap_usd) ? " over" : ""}`}>
                <span style={{ width: `${Math.min(100, (spend / Number(v.monthly_ai_cap_usd)) * 100)}%` }} />
              </div>
              <p className="small muted">
                {usd(spend)} of {usd(Number(v.monthly_ai_cap_usd))} cap
              </p>
            </section>
          )}

          {!!activity.data?.length && (
            <section className="card">
              <h3>Activity</h3>
              <div className="list">
                {activity.data.map((a: { actor_label: string; action: string; created_at: string }, i: number) => (
                  <div key={i} className="small">
                    <span>
                      {a.actor_label}: {a.action}
                    </span>
                    <span className="muted">{when(a.created_at)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
