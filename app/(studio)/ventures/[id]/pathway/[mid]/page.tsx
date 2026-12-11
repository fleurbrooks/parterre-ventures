import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { EXPERTS, KIND_LABEL, done, isFinished, loadPathway } from "@/lib/pathway";
import { focusModule, tickStep } from "@/app/pathway-actions";
import { Ring, StepTick } from "@/components/Pathway";
import { PrintButton } from "@/components/PrintButton";
import { SubmitButton } from "@/components/SubmitButton";

export const maxDuration = 300;

const duration = (m: number | null) => (!m ? null : m < 60 ? `About ${m} minutes` : m < 120 ? "About an hour" : `About ${Math.round(m / 60)} hours`);

/** One part of the pathway: what it achieves, who leads it, and its steps to tick or print. */
export default async function PathwayPart({ params }: { params: Promise<{ id: string; mid: string }> }) {
  const { id, mid } = await params;
  const { supabase, profile } = await requireProfile();
  const access = await ventureAccess(supabase, profile, id);
  if (!access.can("tasks", "view")) notFound();
  const [{ data: v }, modules] = await Promise.all([supabase.from("ventures").select("name,status").eq("id", id).maybeSingle(), loadPathway(supabase, id)]);
  const i = modules.findIndex((m) => m.id === mid);
  if (!v || i < 0) notFound();
  const m = modules[i];
  const canTick = access.can("tasks", "edit") && v.status !== "archived";
  const canTalk = access.can("conversation", "edit") && v.status !== "archived";
  const expert = EXPERTS[m.expert ?? "pm"] ?? EXPERTS.pm;
  const d = done(m);
  const next = m.steps.find((s) => !s.done);
  const after = modules[i + 1];

  return (
    <div className="stack" style={{ gap: 28 }}>
      <section className="stack" style={{ gap: 12 }}>
        <p className="eyebrow">
          Part {i + 1} of {modules.length} · {KIND_LABEL[m.kind]}
        </p>
        <div className="row" style={{ gap: 14, alignItems: "center" }}>
          <Ring d={d} n={m.steps.length} size={40} />
          <h2 style={{ margin: 0 }}>{m.title}</h2>
        </div>
        {m.summary && <p className="lede" style={{ fontSize: 20 }}>{m.summary}</p>}
        <div className="person" style={{ maxWidth: 520 }}>
          <span className="av" style={{ background: expert.color }}>{expert.short}</span>
          <span>
            <b>Led by your {expert.name}</b>
            <span className="sub">{expert.angle}</span>
          </span>
        </div>
      </section>

      {next && canTalk && (
        <section className="card wash no-print">
          <p className="eyebrow" style={{ color: "var(--accent)" }}>Next in this part</p>
          <h3>{next.title}</h3>
          {next.why && <p className="muted" style={{ margin: 0 }}>{next.why}</p>}
          <form action={focusModule.bind(null, id, m.id)} className="row" style={{ gap: 12 }}>
            <SubmitButton pending="Telling your PM…" className="btn big">
              Work on this part now
            </SubmitButton>
            <span className="small muted">Your PM brings these steps forward and shows you where to start.</span>
          </form>
        </section>
      )}

      <section className="stack" style={{ gap: 6 }}>
        <div className="spread" style={{ alignItems: "baseline" }}>
          <h2 className="section-title" style={{ flex: 1 }}>
            Steps · {d} of {m.steps.length} done
          </h2>
          <span className="no-print">
            <PrintButton />
          </span>
        </div>
        <ul className="checklist">
          {m.steps.map((s) => (
            <li key={s.id} className={s.done ? "on" : undefined}>
              {canTick ? (
                <form action={tickStep.bind(null, id, s.id, !s.done)}>
                  <button aria-pressed={s.done}>
                    <StepTick on={s.done} />
                    <span>
                      <span style={{ display: "block" }}>{s.title}</span>
                      <span className="small muted" style={{ display: "block", textDecoration: "none" }}>
                        {[s.owner_label, duration(s.minutes), s.why].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                  </button>
                </form>
              ) : (
                <span className="static">
                  <StepTick on={s.done} />
                  <span>
                    <span style={{ display: "block" }}>{s.title}</span>
                    <span className="small muted" style={{ display: "block" }}>{[s.owner_label, duration(s.minutes), s.why].filter(Boolean).join(" · ")}</span>
                  </span>
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>

      {isFinished(m) && (
        <section className="card wash">
          <h3>This part is done</h3>
          <p className="muted" style={{ margin: 0 }}>
            {after ? (
              <>
                Next on your pathway: <Link href={`/ventures/${id}/pathway/${after.id}`}>{after.title}</Link>.
              </>
            ) : (
              "That was the last part of the pathway. Your PM will suggest what comes next."
            )}
          </p>
        </section>
      )}
    </div>
  );
}
