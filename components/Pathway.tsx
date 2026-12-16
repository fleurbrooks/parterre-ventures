import Link from "next/link";
import { tickStep } from "@/app/pathway-actions";
import { PathwayShell } from "./PathwayShell";
import { currentModule, done, isFinished, progress, type PathModule } from "@/lib/pathway";

/** A small progress ring: how much of a part is done. */
export function Ring({ d, n, size = 24 }: { d: number; n: number; size?: number }) {
  const r = 9;
  const c = 2 * Math.PI * r;
  const f = n ? d / n : 0;
  return (
    <svg className="pw-ring" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r={r} fill="none" stroke="var(--bed-soft, var(--mist))" strokeWidth="3" />
      {f > 0 && (
        <circle
          cx="12"
          cy="12"
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={`${(c * f).toFixed(1)} ${c.toFixed(1)}`}
          transform="rotate(-90 12 12)"
        />
      )}
      {f === 1 && <path d="M8 12.5l2.6 2.6L16 9.6" fill="none" stroke="var(--accent)" strokeWidth="1.8" />}
    </svg>
  );
}

export function StepTick({ on }: { on: boolean }) {
  return (
    <span className={`pw-box${on ? " on" : ""}`} aria-hidden="true">
      {on && (
        <svg width="12" height="12" viewBox="0 0 16 16">
          <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      )}
    </span>
  );
}

/** "Your pathway": the venture's parts down the left, each opening into its small steps. */
export function Pathway({
  ventureId,
  modules,
  canTick,
  canPlan,
  status,
}: {
  ventureId: string;
  modules: PathModule[];
  canTick: boolean;
  canPlan: boolean;
  status: string;
}) {
  const base = `/ventures/${ventureId}`;
  const p = progress(modules);
  const now = currentModule(modules);

  return (
    <nav className="pathway no-print" aria-label="Your pathway">
      <PathwayShell
        summary={
          <span>
            <span className="pw-title">Your pathway</span>
            <span className="pw-sub">
              {modules.length ? `${modules.length} parts · ${p.pct}% done` : status === "drafting" ? "Your PM is planning it now" : "Planned around this venture"}
            </span>
          </span>
        }
      >

        {modules.length === 0 ? (
          <div className="pw-empty">
            {status === "drafting" ? (
              <p className="small muted">Your PM is shaping the parts and steps from your answers. It takes a minute or two.</p>
            ) : status === "proposed" ? (
              <>
                <p className="small muted">Your PM has proposed a pathway for this venture.</p>
                {canPlan && (
                  <Link className="btn" href={`${base}/plan`}>
                    Look over the plan
                  </Link>
                )}
              </>
            ) : canPlan ? (
              <>
                <p className="small muted">Answer eight quick questions and your PM will map out the parts of this venture and the small steps in each.</p>
                <Link className="btn" href={`${base}/plan`}>
                  Plan the pathway
                </Link>
                <span className="small muted">About 5 minutes</span>
              </>
            ) : (
              <p className="small muted">Your PM is getting the pathway ready.</p>
            )}
          </div>
        ) : (
          <ol className="pw-list">
            {modules.map((m) => {
              const d = done(m);
              const finished = isFinished(m);
              return (
                <li key={m.id}>
                  <details className={`pw-mod${m.id === now?.id ? " now" : ""}`} open={m.id === now?.id}>
                    <summary>
                      <Ring d={d} n={m.steps.length} />
                      <span className="pw-name">{m.title}</span>
                      <span className="pw-count">{finished ? "Done" : `${d} of ${m.steps.length}`}</span>
                    </summary>
                    <ul className="pw-steps">
                      {m.steps.map((s) => (
                        <li key={s.id} className={`pw-step${s.done ? " on" : ""}`}>
                          {canTick ? (
                            <form action={tickStep.bind(null, ventureId, s.id, !s.done)}>
                              <button aria-pressed={s.done} title={s.done ? "Mark as not done" : "Tick when done"} aria-label={`${s.done ? "Reopen" : "Tick"}: ${s.title}`}>
                                <StepTick on={s.done} />
                              </button>
                            </form>
                          ) : (
                            <span className="pw-static">
                              <StepTick on={s.done} />
                            </span>
                          )}
                          <Link href={`${base}/steps/${s.id}`} className="pw-step-link">
                            {s.title}
                          </Link>
                        </li>
                      ))}
                      <li className="pw-open">
                        <Link href={`${base}/pathway/${m.id}`}>{finished ? "See this part" : m.id === now?.id ? "Open this part" : "Start work here"}</Link>
                      </li>
                    </ul>
                  </details>
                </li>
              );
            })}
          </ol>
        )}

        <div className="pw-foot">
          <Link href={`${base}/team`}>Your team</Link>
          <Link href={`${base}/checklists`}>Checklists</Link>
          {canPlan && modules.length > 0 && <Link href={`${base}/plan`}>{status === "proposed" ? "See the revised plan" : status === "drafting" ? "Revising the plan…" : "Revise the plan"}</Link>}
        </div>
      </PathwayShell>
    </nav>
  );
}
