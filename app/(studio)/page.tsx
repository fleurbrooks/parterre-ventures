import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { STATUS_LABEL, usd } from "@/lib/format";
import { AutoRefresh } from "@/components/AutoRefresh";

export const metadata = { title: "Portfolio" };

function monthStart() {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}

export default async function Portfolio() {
  const { supabase, profile } = await requireProfile();
  const [{ data: ventures }, { data: pending }, { data: usage }, { data: settings }] = await Promise.all([
    supabase.from("ventures").select("*").neq("status", "archived").order("created_at"),
    supabase.from("approvals").select("id,venture_id,title,est_cost_aud").eq("status", "pending"),
    supabase.from("ai_usage").select("venture_id,cost_usd").gte("created_at", monthStart()),
    supabase.from("studio_settings").select("monthly_ai_cap_usd").eq("id", 1).maybeSingle(),
  ]);
  const spend = new Map<string, number>();
  let total = 0;
  for (const u of usage ?? []) {
    total += Number(u.cost_usd);
    if (u.venture_id) spend.set(u.venture_id, (spend.get(u.venture_id) ?? 0) + Number(u.cost_usd));
  }
  const pendingBy = new Map<string, number>();
  for (const p of pending ?? []) pendingBy.set(p.venture_id, (pendingBy.get(p.venture_id) ?? 0) + 1);
  const anyBusy = (ventures ?? []).some((v) => v.pm_busy);

  return (
    <>
      <AutoRefresh active={anyBusy} />
      <div className="spread">
        <div className="stack" style={{ gap: 4 }}>
          <p className="eyebrow">Portfolio</p>
          <h1>{profile.is_owner ? "Your ventures" : "Your projects"}</h1>
        </div>
        {profile.is_owner && (
          <Link href="/ideas/new" className="btn">
            Add ideas
          </Link>
        )}
      </div>

      {profile.is_owner && (
        <div className="row small muted">
          <span>
            AI spend this month: <strong style={{ color: "var(--ink)" }}>{usd(total)}</strong>
            {settings && <> of {usd(Number(settings.monthly_ai_cap_usd))} cap</>}
          </span>
          {!!pending?.length && (
            <Link href="/approvals" className="pill terra">
              {pending.length} waiting for your approval
            </Link>
          )}
        </div>
      )}

      {!ventures?.length ? (
        <div className="card wash">
          <h2>No ventures yet</h2>
          <p>{profile.is_owner ? "Add your ideas, one line each, and a Project Manager starts on each one." : "Fleur hasn't added you to a venture yet."}</p>
        </div>
      ) : (
        <div className="grid">
          {ventures.map((v) => {
            const s = spend.get(v.id) ?? 0;
            const cap = Number(v.monthly_ai_cap_usd);
            return (
              <Link key={v.id} href={`/ventures/${v.id}`} className="card" style={v.brand_color ? { borderTop: `4px solid ${v.brand_color}` } : undefined}>
                <div className="spread">
                  <h2>{v.name}</h2>
                  <span className={`pill${v.status === "paused" ? " terra" : ""}`}>{v.pm_busy ? "Working…" : STATUS_LABEL[v.status]}</span>
                </div>
                {v.one_liner && <p className="muted small">{v.one_liner}</p>}
                <p style={{ fontWeight: 600 }}>{v.headline ?? (v.pm_busy ? "The Project Manager is writing the pitch." : "Nothing new yet.")}</p>
                {pendingBy.get(v.id) && <span className="pill terra">{pendingBy.get(v.id)} to approve</span>}
                {profile.is_owner && (
                  <div className="stack" style={{ gap: 4 }}>
                    <div className={`bar${s >= cap ? " over" : ""}`}>
                      <span style={{ width: `${Math.min(100, (s / cap) * 100)}%` }} />
                    </div>
                    <p className="small muted">
                      {usd(s)} of {usd(cap)} this month
                    </p>
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
