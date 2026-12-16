import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { EXPERTS, KIND_LABEL, done, isFinished, isTeamStep, loadPathway } from "@/lib/pathway";
import { editStep, focusModule, handStepsToTeam, tickStep } from "@/app/pathway-actions";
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
  // Steps across the whole pathway that sit with a person and are still open.
  const withPeople = modules.flatMap((x) => x.steps).filter((st) => !st.done && !isTeamStep(st)).length;
  const meta = (st: (typeof m.steps)[number]) =>
    [isTeamStep(st) ? `Your team${st.owner_label && !/team/i.test(st.owner_label) ? ` · ${st.owner_label}` : ""}` : st.owner_label, duration(st.minutes), st.why].filter(Boolean).join(" · ");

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

      {canTick && withPeople >= 3 && (
        <form action={handStepsToTeam.bind(null, id)} className="card wash row no-print" style={{ gap: 14, alignItems: "center", justifyContent: "space-between" }}>
          <span>
            <b>{withPeople} open steps are with people.</b>{" "}
            <span className="muted">Let the team take everything it can, so you only do what truly needs you: approving spend, contacting people and going public.</span>
          </span>
          <SubmitButton pending="Handing over…" className="btn">
            Hand them to the team
          </SubmitButton>
        </form>
      )}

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
                        {meta(s)}
                      </span>
                    </span>
                  </button>
                </form>
              ) : (
                <span className="static">
                  <StepTick on={s.done} />
                  <span>
                    <span style={{ display: "block" }}>{s.title}</span>
                    <span className="small muted" style={{ display: "block" }}>{meta(s)}</span>
                  </span>
                </span>
              )}
              <Link href={`/ventures/${id}/steps/${s.id}`} className="step-open no-print">
                {s.done ? "See the guide" : "Open the step-by-step guide"}
              </Link>
              {canTick && !s.done && (
                <details className="step-change no-print">
                  <summary>{isTeamStep(s) ? "Step in or change" : "Change or hand to the team"}</summary>
                  <form action={editStep.bind(null, id, s.id)} className="stack" style={{ gap: 8 }}>
                    <input name="title" defaultValue={s.title} aria-label="Step" />
                    <div className="row" style={{ gap: 8 }}>
                      {isTeamStep(s) ? (
                        <button className="btn ghost small" name="owner" value="me">I&apos;ll do this myself</button>
                      ) : (
                        <button className="btn small" name="owner" value="team">Hand to the team</button>
                      )}
                      <button className="btn ghost small" name="owner" value="">Save wording</button>
                    </div>
                  </form>
                </details>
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
