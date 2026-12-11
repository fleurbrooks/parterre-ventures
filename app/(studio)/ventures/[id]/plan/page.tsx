import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { EXPERTS, KIND_LABEL, QUESTIONS, type Proposal } from "@/lib/pathway";
import { approvePathway, requestPathwayChanges, saveSetupAnswers, saveSetupDraft } from "@/app/pathway-actions";
import { ClearDraft, DraftForm } from "@/components/DraftForm";
import { AutoRefresh } from "@/components/AutoRefresh";
import { SubmitButton } from "@/components/SubmitButton";

export const metadata = { title: "Plan the pathway" };
export const maxDuration = 300;

const mins = (m: number) => (m < 60 ? `${m} min` : m < 120 ? "about an hour" : `about ${Math.round(m / 60)} hours`);

/** The setup (or revision) questionnaire, then the Project Manager's proposed pathway to approve. */
export default async function Plan({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string; problem?: string }> }) {
  const { id } = await params;
  const { edit, problem } = await searchParams;
  const { supabase, profile } = await requireProfile();
  const { data: v } = await supabase.from("ventures").select("*").eq("id", id).maybeSingle();
  if (!v) notFound();
  const access = await ventureAccess(supabase, profile, id);
  if (!access.can("tasks", "edit")) redirect(`/ventures/${id}`);
  if (!("pathway_status" in v)) {
    return (
      <section className="card stack" style={{ maxWidth: 720 }}>
        <h2>One quick database update first</h2>
        <p className="muted">The pathway needs its tables in the database. Run update-7-pathway.sql in Supabase&apos;s SQL editor, then come back here.</p>
      </section>
    );
  }

  const status: string = v.pathway_status ?? "none";
  const stored = (v.setup_answers ?? {}) as Record<string, unknown>;
  const answers = Object.fromEntries(Object.entries(stored).filter(([, x]) => typeof x === "string")) as Record<string, string>;
  const draft = (stored._draft ?? {}) as Record<string, string>;
  const draftKey = `setup-draft-${id}`;
  const proposal = v.pathway_proposal as Proposal | null;
  const revising = status === "live";

  if (status === "drafting") {
    return (
      <section className="hero" aria-live="polite">
        <AutoRefresh active ms={4000} />
        <ClearDraft storageKey={draftKey} />
        <div className="hero-body">
          <p className="hero-eyebrow">
            <span className="dot live" /> Planning
          </p>
          <h2 className="hero-title">Your PM is shaping the pathway</h2>
          <p className="hero-why">
            It&apos;s choosing the parts this venture needs and the small steps inside each, from your answers{v.pathway_feedback ? " and the changes you asked for" : ""}. It usually takes one or two minutes, and this page updates by itself.
          </p>
        </div>
      </section>
    );
  }

  if (status === "proposed" && proposal && edit !== "1") {
    const stepCount = proposal.modules.reduce((n, m) => n + m.steps.length, 0);
    return (
      <div className="stack" style={{ gap: 28 }}>
        <ClearDraft storageKey={draftKey} />
        <section className="stack" style={{ gap: 10 }}>
          <p className="eyebrow">{revising ? "Revised plan" : "Proposed plan"}</p>
          <h2>Your pathway, as your PM sees it</h2>
          <p className="lede" style={{ fontSize: 19 }}>{proposal.summary}</p>
          <p className="small muted">
            {proposal.modules.length} parts and {stepCount} small steps. Untick any part you don&apos;t want, then use the plan. You can revise it any time.
          </p>
        </section>

        {problem === "empty" && <p className="card" style={{ color: "var(--alert)" }}>Keep at least one part ticked.</p>}

        <form action={approvePathway.bind(null, id)} className="stack" style={{ gap: 14 }}>
          {proposal.modules.map((m, i) => (
            <div key={i} className="plan-mod">
              <label className="check" style={{ fontWeight: 600, fontSize: 18, alignItems: "flex-start" }}>
                <input type="checkbox" name="keep" value={i} defaultChecked style={{ width: 20, height: 20, marginTop: 4, accentColor: "var(--accent)" }} />
                <span>
                  <span style={{ fontFamily: "var(--serif)", fontWeight: 500, fontSize: 21 }}>
                    {i + 1}. {m.title}
                  </span>
                  <span className="small muted" style={{ display: "block", fontWeight: 400 }}>{m.summary}</span>
                </span>
              </label>
              <div className="row" style={{ gap: 8 }}>
                <span className="chip">{KIND_LABEL[m.kind]}</span>
                <span className="chip">Led by {EXPERTS[m.expert]?.name ?? "Project Manager"}</span>
              </div>
              <ol>
                {m.steps.map((s, j) => (
                  <li key={j}>
                    {s.title}
                    <span className="why">
                      {" "}
                      · {s.owner_label || "Project Manager"}
                      {s.minutes ? ` · ${mins(s.minutes)}` : ""}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          ))}

          {proposal.human_experts.length > 0 && (
            <div className="card wash">
              <h3>People worth considering</h3>
              <p className="small muted">These go on the Team page with a ready-made brief for each, for when the time comes.</p>
              <div className="rows">
                {proposal.human_experts.map((h, i) => (
                  <div key={i}>
                    <span>
                      <strong>{h.role}</strong>
                      <span className="sub">{h.when_needed}</span>
                    </span>
                    <span className="meta">{h.fee_note}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="row" style={{ gap: 12 }}>
            <SubmitButton pending="Setting it up…" className="btn big">
              Use this pathway
            </SubmitButton>
            <Link href={`/ventures/${id}/plan?edit=1`} className="btn ghost big">
              Change my answers
            </Link>
          </div>
        </form>

        <form action={requestPathwayChanges.bind(null, id)} className="card stack">
          <h3>Or ask for changes</h3>
          <label htmlFor="feedback" style={{ fontWeight: 400, color: "var(--muted)" }}>
            For example: put the brand before the numbers, add a part for Etsy, make the first day lighter.
          </label>
          <textarea id="feedback" name="feedback" rows={3} required />
          <div>
            <SubmitButton pending="Sending…" className="btn outline">
              Redraft the plan
            </SubmitButton>
          </div>
        </form>
      </div>
    );
  }

  const prefill: Record<string, string> = { what: v.one_liner ?? v.original_idea ?? "", ...answers, ...draft };

  return (
    <div className="stack" style={{ gap: 24, maxWidth: 760 }}>
      <section className="stack" style={{ gap: 10 }}>
        <p className="eyebrow">{revising ? "Revise the plan" : "Plan the pathway"}</p>
        <h2>{revising ? "What has changed?" : `Eight quick questions about ${v.name}`}</h2>
        <p className="muted">
          {revising
            ? "Update any answer and your PM will redraft the pathway. Steps you've already ticked stay ticked."
            : "Your PM uses your answers to choose the parts of this venture and the small steps inside each. About five minutes. Short answers are fine."}
        </p>
      </section>
      {problem === "setup" && <p className="card" style={{ color: "var(--alert)" }}>That didn&apos;t save. Please try again.</p>}
      <DraftForm
        action={saveSetupAnswers.bind(null, id)}
        saveDraft={saveSetupDraft.bind(null, id)}
        storageKey={draftKey}
        keys={QUESTIONS.map((q) => q.key)}
        className="stack"
        style={{ gap: 26 }}
      >
        {QUESTIONS.map((q) =>
          q.options ? (
            <fieldset key={q.key} className="q">
              <legend>{q.label}</legend>
              {q.hint && <span className="hint">{q.hint}</span>}
              <div className="opts" style={{ marginTop: 6 }}>
                {q.options.map((o) => (
                  <label key={o}>
                    <input type="radio" name={q.key} value={o} defaultChecked={prefill[q.key] === o} />
                    {o}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : (
            <label key={q.key} className="q" htmlFor={`q-${q.key}`}>
              <span className="q-label">{q.label}</span>
              {q.hint && <span className="hint">{q.hint}</span>}
              <textarea id={`q-${q.key}`} name={q.key} rows={q.key === "what" ? 2 : 3} defaultValue={prefill[q.key] ?? ""} />
            </label>
          ),
        )}
        <div className="row" style={{ gap: 14 }}>
          <SubmitButton pending="Sending to your PM…" className="btn big">
            {revising ? "Redraft my pathway" : "Plan my pathway"}
          </SubmitButton>
          <span className="small muted">Takes your PM a minute or two.</span>
        </div>
      </DraftForm>
    </div>
  );
}
