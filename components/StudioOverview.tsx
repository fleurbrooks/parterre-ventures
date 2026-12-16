import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { aud, cleanDrivers, horizonFor, paybackLabel, project, totals, type Item, type Template } from "@/lib/money";
import { brisbaneDate, dayLabel } from "@/lib/marketing";

/** Money and Marketing across every venture, for the Studio owner. */
export async function StudioOverview({ supabase, ventures }: { supabase: SupabaseClient; ventures: { id: string; name: string }[] }) {
  if (!ventures.length) return null;
  const [itemsRes, modelsRes, postsRes] = await Promise.all([
    supabase.from("finance_items").select("venture_id,kind,amount_aud,status,approval_id"),
    supabase.from("finance_models").select("venture_id,template,drivers"),
    supabase.from("posts").select("venture_id,scheduled_for").neq("status", "posted").gte("scheduled_for", new Date().toISOString()).order("scheduled_for"),
  ]);
  if (itemsRes.error || modelsRes.error) return null; // Before the database update is run.
  const items = (itemsRes.data ?? []) as (Item & { venture_id: string })[];
  const models = new Map((modelsRes.data ?? []).map((m) => [m.venture_id as string, m as { template: Template; drivers: unknown }]));
  const nextPost = new Map<string, string>();
  for (const p of postsRes.data ?? []) if (!nextPost.has(p.venture_id)) nextPost.set(p.venture_id, p.scheduled_for);

  const rows = ventures.map((v) => {
    const mine = items.filter((i) => i.venture_id === v.id);
    const t = totals(mine);
    const m = models.get(v.id);
    const payback = m && m.template !== "spend" ? project(cleanDrivers(m.drivers, m.template), "expected", t.upfront, t.monthly, t.incomeAll, horizonFor(m.template)).payback : undefined;
    return { v, t, payback, template: m?.template ?? "product", started: mine.length > 0 || !!m, next: nextPost.get(v.id) };
  });
  const ids = new Set(ventures.map((v) => v.id));
  const all = totals(items.filter((i) => ids.has(i.venture_id)));

  return (
    <section className="stack" style={{ gap: 14 }} aria-labelledby="mm">
      <div className="spread" style={{ alignItems: "baseline" }}>
        <h2 id="mm" className="section-title" style={{ flex: 1 }}>
          Money and marketing
        </h2>
      </div>
      <div className="figs">
        <div>
          <span>Spent across ventures</span>
          <strong>{aud(all.spent)}</strong>
        </div>
        <div>
          <span>Still to spend</span>
          <strong>{aud(all.toSpend)}</strong>
        </div>
        <div>
          <span>Monthly running costs</span>
          <strong>{aud(all.monthly)}</strong>
        </div>
        <div>
          <span>Posts planned ahead</span>
          <strong>{(postsRes.data ?? []).length}</strong>
        </div>
      </div>
      <div className="scroll">
        <table className="ledger">
          <thead>
            <tr>
              <th>Venture</th>
              <th className="n">Spent</th>
              <th className="n">Still to spend</th>
              <th>Pays back</th>
              <th>Next post</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ v, t, payback, template, started, next }) => (
              <tr key={v.id}>
                <td>
                  <Link href={`/ventures/${v.id}/money`}>{v.name}</Link>
                </td>
                <td className="n">{started ? aud(t.spent) : "–"}</td>
                <td className="n">{started ? aud(t.toSpend) : "–"}</td>
                <td>{payback === undefined ? <span className="muted">{started ? "Tracking spend" : "Not set up"}</span> : paybackLabel(payback, template)}</td>
                <td>
                  <Link href={`/ventures/${v.id}/marketing`}>{next ? dayLabel(brisbaneDate(next)) : "Plan one"}</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
