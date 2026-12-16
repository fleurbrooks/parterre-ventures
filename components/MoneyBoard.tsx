"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { SCENARIOS, TEMPLATES, DEFAULT_DRIVERS, aud, horizonFor, paybackLabel, driverLabels, driverRanges, project, type Drivers, type Scenario, type Template } from "@/lib/money";

type Save = (input: { template: string; drivers: Drivers; budget_aud: number | null }) => Promise<{ ok: boolean }>;

/**
 * The live part of Money: four key figures, a cash chart with payback, scenarios, and sliders.
 * People who can edit save as they move; everyone else can still try numbers without saving.
 */
export function MoneyBoard({
  template: t0,
  drivers: d0,
  budget: b0,
  spent,
  toSpend,
  upfront,
  monthlyListed,
  oneOffIncome,
  canEdit,
  save,
}: {
  template: Template;
  drivers: Drivers;
  budget: number | null;
  spent: number;
  toSpend: number;
  upfront: number;
  monthlyListed: number;
  oneOffIncome: number;
  canEdit: boolean;
  save: Save;
}) {
  const [template, setTemplate] = useState<Template>(t0);
  const [d, setD] = useState<Drivers>(d0);
  const [budget, setBudget] = useState<string>(b0 ? String(b0) : "");
  const [scen, setScen] = useState<Scenario>("expected");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const last = useRef(JSON.stringify({ t0, d0, b0: b0 ? String(b0) : "" }));
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  useEffect(() => {
    const now = JSON.stringify({ t0: template, d0: d, b0: budget });
    if (!canEdit || now === last.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setState("saving");
      start(async () => {
        const r = await saveRef.current({ template, drivers: d, budget_aud: Number(budget) || null }).catch(() => ({ ok: false }));
        if (r.ok) last.current = now;
        setState(r.ok ? "saved" : "failed");
      });
    }, 700);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [template, d, budget, canEdit]);

  const labels = driverLabels(template);
  const ranges = driverRanges(template);
  const months = horizonFor(template);
  const p = project(d, scen, upfront, monthlyListed, oneOffIncome, months);
  const tracking = template === "spend";
  const budgetN = Number(budget) || 0;
  const used = spent + toSpend;

  const pickTemplate = (k: Template) => {
    setTemplate(k);
    if (k !== template && k !== "spend" && (template === "spend" || JSON.stringify(d) === JSON.stringify(DEFAULT_DRIVERS[template]))) setD(DEFAULT_DRIVERS[k]);
  };

  return (
    <section className="stack" style={{ gap: 22 }} aria-label="Money at a glance">
      <div className="figs">
        <div>
          <span>Spent so far</span>
          <strong>{aud(spent)}</strong>
        </div>
        <div>
          <span>Still to spend</span>
          <strong>{aud(toSpend)}</strong>
        </div>
        {tracking ? (
          <>
            <div>
              <span>Budget</span>
              <strong>{budgetN ? aud(budgetN) : "Not set"}</strong>
            </div>
            <div>
              <span>Left in the budget</span>
              <strong className={budgetN && budgetN - used < 0 ? "warn" : "good"}>{budgetN ? aud(budgetN - used) : "–"}</strong>
            </div>
          </>
        ) : (
          <>
            <div>
              <span>Profit in year one</span>
              <strong className={p.yearOne >= 0 ? "good" : "warn"}>{aud(p.yearOne)}</strong>
            </div>
            <div>
              <span>Pays back</span>
              <strong className={p.payback !== null ? "good" : "warn"}>{paybackLabel(p.payback, template)}</strong>
            </div>
          </>
        )}
      </div>

      <div className="money-kind" role="group" aria-label="How this venture makes money">
        {TEMPLATES.map((k) => (
          <button key={k.key} type="button" aria-pressed={template === k.key} onClick={() => pickTemplate(k.key)} title={k.for} disabled={!canEdit && template !== k.key}>
            {k.name}
          </button>
        ))}
      </div>

      {tracking ? (
        <div className="stack" style={{ gap: 10, maxWidth: 560 }}>
          <div className="meter" aria-hidden="true">
            <i style={{ width: `${budgetN ? Math.min(100, (spent / budgetN) * 100) : 0}%` }} />
            <i className="planned" style={{ width: `${budgetN ? Math.min(100, (toSpend / budgetN) * 100) : 0}%` }} />
          </div>
          <p className="small muted">{budgetN ? `${aud(spent)} spent and ${aud(toSpend)} still to spend, of a ${aud(budgetN)} budget.` : "Set a budget to see how much is left."}</p>
        </div>
      ) : (
        <div className="money-grid">
          <div className="stack" style={{ gap: 10 }}>
            <div className="scen" role="group" aria-label="Scenario">
              {(Object.keys(SCENARIOS) as Scenario[]).map((k) => (
                <button key={k} type="button" aria-pressed={scen === k} onClick={() => setScen(k)}>
                  {SCENARIOS[k].label}
                </button>
              ))}
            </div>
            <CashChart points={p.points} payback={p.payback} startMonth={d.start_month} />
            <p className="small muted">
              Cash month by month after the one-off costs. {scen === "cautious" ? "Cautious: 40% fewer sales and half the growth." : scen === "hopeful" ? "Hopeful: 40% more sales and faster growth." : "Expected: the numbers as set."}
            </p>
            <dl className="money-facts">
              <div>
                <dt>Margin on each sale</dt>
                <dd>{d.price > 0 ? `${Math.round(p.margin * 100)}%` : "–"}</dd>
              </div>
              <div>
                <dt>Sales a month to cover running costs</dt>
                <dd>{p.breakEvenSales ?? "–"}</dd>
              </div>
              <div>
                <dt>Most money in at once</dt>
                <dd>{aud(Math.min(0, p.lowest))}</dd>
              </div>
              <div>
                <dt>Running costs a month</dt>
                <dd>{aud(p.running)}</dd>
              </div>
            </dl>
          </div>
          <div className="ctl">
            {(Object.keys(labels) as (keyof Drivers)[]).map((k) => {
              const [min, max, step] = ranges[k];
              const val = d[k];
              const shown = k === "growth_pct" ? `${val}%` : k === "units" || k === "start_month" ? String(val) : aud(val, step < 1);
              return (
                <label key={k}>
                  <span>{labels[k]}</span>
                  <output>{shown}</output>
                  <input type="range" min={min} max={Math.max(max, val)} step={step} value={val} onChange={(e) => setD({ ...d, [k]: Number(e.target.value) })} data-nodraft />
                </label>
              );
            })}
            {monthlyListed > 0 && <p className="small muted">Plus {aud(monthlyListed)} a month of running costs listed below.</p>}
          </div>
        </div>
      )}

      <div className="row" style={{ gap: 14 }}>
        <label className="budget">
          <span>Budget for the next 90 days</span>
          <input inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^\d.]/g, ""))} placeholder="For example 2000" disabled={!canEdit} data-nodraft />
        </label>
        <span className="small muted" role="status">
          {canEdit ? (state === "saving" ? "Saving…" : state === "saved" ? "Saved" : state === "failed" ? "Not saved. Try again in a moment." : "") : "Try the numbers: changes here are just for you."}
        </span>
      </div>
    </section>
  );
}

function CashChart({ points, payback, startMonth }: { points: number[]; payback: number | null; startMonth: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth || 640));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 240,
    pl = 64,
    pr = 12,
    pt = 14,
    pb = 28;
  const n = points.length - 1;
  const lo = Math.min(0, ...points),
    hi = Math.max(0, ...points),
    rng = hi - lo || 1;
  const x = (i: number) => pl + (i * (w - pl - pr)) / n;
  const y = (c: number) => pt + ((hi - c) * (H - pt - pb)) / rng;
  const line = points.map((c, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(c).toFixed(1)}`).join(" ");
  const area = `${line} L${x(n)} ${y(0)} L${x(0)} ${y(0)} Z`;
  const ticks = [lo, 0, hi].filter((t, i, a) => a.indexOf(t) === i && (t === 0 || Math.abs(t) > rng * 0.12));
  return (
    <svg ref={ref} className="cash-chart" viewBox={`0 0 ${w} ${H}`} role="img" aria-label={`Cash over ${n} months. ${payback === null ? "Does not pay back in that time." : `Pays back in month ${payback}.`}`}>
      {startMonth > 0 && startMonth < n && <rect x={x(0)} y={pt} width={x(startMonth) - x(0)} height={H - pt - pb} fill="var(--wash)" />}
      {startMonth > 0 && startMonth < n && (
        <text x={x(0) + 6} y={H - pb - 8} fontSize="12" fill="var(--muted)">
          Setting up
        </text>
      )}
      <path d={area} fill="var(--accent)" opacity="0.1" />
      <line x1={pl} x2={w - pr} y1={y(0)} y2={y(0)} stroke="var(--line-strong)" strokeWidth="1.5" />
      {ticks.map((t) => (
        <text key={t} x={pl - 8} y={y(t) + 4} textAnchor="end" fontSize="12" fill="var(--muted)">
          {aud(t)}
        </text>
      ))}
      {(w < 480 ? [0, n / 2, n] : [0, n / 4, n / 2, (3 * n) / 4, n]).map((m) => (
        <text key={m} x={x(m)} y={H - 8} textAnchor={m === 0 ? "start" : m === n ? "end" : "middle"} fontSize="12" fill="var(--muted)">
          {m ? (n > 24 ? `Year ${m / 12}` : `Month ${m}`) : "Now"}
        </text>
      ))}
      {payback !== null && payback > 0 && (
        <>
          <line x1={x(payback)} x2={x(payback)} y1={pt} y2={H - pb} stroke="var(--brass)" strokeDasharray="4 4" />
          <text x={Math.min(x(payback) + 6, w - 80)} y={pt + 12} fontSize="12.5" fontWeight="700" fill="var(--brass)">
            Pays back
          </text>
        </>
      )}
      <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" />
    </svg>
  );
}
