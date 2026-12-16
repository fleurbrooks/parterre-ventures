import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { aud, cleanDrivers, horizonFor, project, totals, type Item, type Template } from "@/lib/money";
import { POST_STATUS, brisbaneDate, brisbaneTime, dayLabel, niceTime, type PostStatus } from "@/lib/marketing";

/** Two small cards on a venture's Home: where the money stands and what goes out next. */
export async function SpaceCards({ supabase, ventureId, money, marketing }: { supabase: SupabaseClient; ventureId: string; money: boolean; marketing: boolean }) {
  if (!money && !marketing) return null;
  const base = `/ventures/${ventureId}`;
  const [itemsRes, modelRes, nextRes] = await Promise.all([
    money ? supabase.from("finance_items").select("kind,amount_aud,status,approval_id").eq("venture_id", ventureId) : Promise.resolve({ data: null, error: null }),
    money ? supabase.from("finance_models").select("template,drivers").eq("venture_id", ventureId).maybeSingle() : Promise.resolve({ data: null, error: null }),
    marketing
      ? supabase.from("posts").select("title,channel,status,scheduled_for").eq("venture_id", ventureId).neq("status", "posted").gte("scheduled_for", new Date().toISOString()).order("scheduled_for").limit(1)
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (itemsRes.error || nextRes.error) return null; // Before the database update is run.

  let moneyLine = "";
  let moneyBig = "";
  if (money) {
    const items = (itemsRes.data ?? []) as Item[];
    const m = modelRes.data as { template: Template; drivers: unknown } | null;
    const t = totals(items);
    if (!m && !items.length) {
      moneyBig = "Not started";
      moneyLine = "List the costs and see when it pays back";
    } else if (m && m.template !== "spend") {
      const p = project(cleanDrivers(m.drivers, m.template), "expected", t.upfront, t.monthly, t.incomeAll, horizonFor(m.template));
      moneyBig = p.payback === null ? `Not paying back in ${horizonFor(m.template) / 12} years` : p.payback === 0 ? "Paid back" : `Pays back in month ${p.payback}`;
      moneyLine = `${aud(t.spent)} spent, ${aud(t.toSpend)} still to spend`;
    } else {
      moneyBig = `${aud(t.spent)} spent`;
      moneyLine = `${aud(t.toSpend)} still to spend`;
    }
  }
  const next = (nextRes.data ?? [])[0] as { title: string; channel: string; status: PostStatus; scheduled_for: string } | undefined;

  return (
    <section className="space-cards no-print" aria-label="Money and Marketing">
      {money && (
        <Link href={`${base}/money`} className="card space-card">
          <span className="tile-head">Money</span>
          <span className="big">{moneyBig}</span>
          <span className="small muted">{moneyLine}</span>
        </Link>
      )}
      {marketing && (
        <Link href={`${base}/marketing`} className="card space-card">
          <span className="tile-head">Marketing</span>
          <span className="big">{next ? next.title : "Nothing planned yet"}</span>
          <span className="small muted">
            {next
              ? `${next.channel} · ${dayLabel(brisbaneDate(next.scheduled_for))} ${niceTime(brisbaneTime(next.scheduled_for))} · ${POST_STATUS[next.status]}`
              : "Plan the next posts on the calendar"}
          </span>
        </Link>
      )}
    </section>
  );
}
