import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { usd, when } from "@/lib/format";
import { proposeAction, setVentureStatus } from "@/app/actions";
import { SubmitButton } from "@/components/SubmitButton";
import { BriefForm } from "@/components/BriefForm";

export const maxDuration = 300;

type Task = { id: string; title: string; status: string; owner_label: string | null };

const STATUS_WORD: Record<string, string> = { doing: "Working now", todo: "Up next", waiting: "Up next", done: "Done" };

function monthStart() {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}

export default async function Work({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile } = await requireProfile();
  const { data: v } = await supabase.from("ventures").select("*").eq("id", id).maybeSingle();
  if (!v) notFound();
  const access = await ventureAccess(supabase, profile, id);

  const [tasks, dels, usage, activity, talk] = await Promise.all([
    access.can("tasks", "view")
      ? supabase.from("tasks").select("id,title,status,owner_label").eq("venture_id", id).order("position").order("created_at")
      : Promise.resolve({ data: [] as Task[] }),
    access.can("deliverables", "view")
      ? supabase.from("deliverables").select("id,title,kind,created_at").eq("venture_id", id).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as { id: string; title: string; kind: string; created_at: string }[] }),
    access.can("costs", "view")
      ? supabase.from("ai_usage").select("cost_usd").eq("venture_id", id).gte("created_at", monthStart())
      : Promise.resolve({ data: null }),
    supabase.from("activity").select("actor_label,action,created_at").eq("venture_id", id).order("created_at", { ascending: false }).limit(10),
    access.can("conversation", "view")
      ? supabase.from("messages").select("task_id").eq("venture_id", id).not("task_id", "is", null)
      : Promise.resolve({ data: [] as { task_id: string }[] }),
  ]);
  const comments = new Map<string, number>();
  for (const m of (talk.data ?? []) as { task_id: string }[]) comments.set(m.task_id, (comments.get(m.task_id) ?? 0) + 1);
  const order = ["doing", "todo", "waiting", "done"];
  const all = ((tasks.data ?? []) as Task[]).sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  const spend = usage.data ? usage.data.reduce((s: number, r: { cost_usd: number }) => s + Number(r.cost_usd), 0) : null;

  return (
    <div className="two">
      <div className="stack" style={{ gap: 36 }}>
        {access.can("deliverables", "view") && (
          <section className="stack" style={{ gap: 0 }} aria-labelledby="files">
            <h2 id="files" className="section-title">Documents</h2>
            <div className="rows">
              {(dels.data ?? []).length === 0 && <p className="muted">The pitch and research will appear here.</p>}
              {(dels.data ?? []).map((d) => (
                <Link key={d.id} href={`/ventures/${id}/deliverables/${d.id}`}>
                  <span style={{ fontFamily: "var(--serif)", fontSize: 21 }}>{d.title}</span>
                  <span className="meta">
                    {d.kind} · {when(d.created_at)}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {access.can("tasks", "view") && (
          <section className="stack" style={{ gap: 0 }} aria-labelledby="tasks">
            <h2 id="tasks" className="section-title">All work</h2>
            <div className="rows">
              {all.map((t) => (
                <Link key={t.id} href={`/ventures/${id}/work/${t.id}`}>
                  <span className={`dot${t.status === "done" ? "" : t.status === "doing" ? " live" : " quiet"}`} />
                  <span>
                    {t.title}
                    <span className="sub">
                      {STATUS_WORD[t.status]} · {t.owner_label ?? "Project Manager"}
                      {comments.get(t.id) ? ` · ${comments.get(t.id)} ${comments.get(t.id) === 1 ? "comment" : "comments"}` : ""}
                    </span>
                  </span>
                  <span className="meta" aria-hidden="true">Open →</span>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>

      <aside className="stack" style={{ gap: 28 }}>
        {access.can("conversation", "edit") && v.status !== "archived" && (
          <details className="card no-print">
            <summary style={{ cursor: "pointer", fontFamily: "var(--serif)", fontSize: 22 }}>Update the brief</summary>
            <p className="small muted" style={{ marginTop: 10 }}>Add new details, direction or files. Everything done so far stays, and the Project Manager adjusts the plan to match.</p>
            <div style={{ marginTop: 12 }}>
              <BriefForm mode="update" ventureId={id} />
            </div>
          </details>
        )}
        {access.can("approvals", "propose") && v.status !== "archived" && (
          <details className="card no-print">
            <summary style={{ cursor: "pointer", fontFamily: "var(--serif)", fontSize: 22 }}>Suggest a purchase or outside step</summary>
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
                <SubmitButton>Send</SubmitButton>
              </div>
            </form>
          </details>
        )}

        {spend !== null && (
          <section className="stack" style={{ gap: 10 }}>
            <h2 className="section-title">AI cost this month</h2>
            <div className={`bar${spend >= Number(v.monthly_ai_cap_usd) ? " over" : ""}`}>
              <span style={{ width: `${Math.min(100, (spend / Number(v.monthly_ai_cap_usd)) * 100)}%` }} />
            </div>
            <p className="small muted">
              {usd(spend)} of {usd(Number(v.monthly_ai_cap_usd))}
            </p>
          </section>
        )}

        {!!activity.data?.length && (
          <section className="stack" style={{ gap: 0 }}>
            <h2 className="section-title">Recent activity</h2>
            <div className="rows small">
              {activity.data.map((a: { actor_label: string; action: string; created_at: string }, i: number) => (
                <div key={i}>
                  <span>
                    {a.actor_label}: {a.action}
                  </span>
                  <span className="meta">{when(a.created_at)}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {access.isOwner && (
          <form className="row no-print">
            {v.status === "paused" ? (
              <button className="btn ghost" formAction={setVentureStatus.bind(null, id, "active")}>Resume</button>
            ) : (
              <button className="btn ghost" formAction={setVentureStatus.bind(null, id, "paused")}>Pause (stops AI spend)</button>
            )}
            <Link className="btn quiet" href={`/manage#v-${id}`}>Restart, archive or delete</Link>
          </form>
        )}
      </aside>
    </div>
  );
}
