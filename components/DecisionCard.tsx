import Link from "next/link";
import { answerDecision, reopenDecision } from "@/app/inbox-actions";
import { aud, when } from "@/lib/format";
import { renderMarkdown } from "@/lib/markdown";
import type { Post } from "@/lib/inbox";

/** One decision for Fleur: the question, the advice, and one-tap answers (or her own words). */
export function DecisionCard({ p, showVenture = true }: { p: Post; showVenture?: boolean }) {
  const options = p.options?.length ? p.options : ["Yes", "No"];
  const rec = p.recommended ?? -1;
  if (p.status === "answered") {
    return (
      <div className="card wash decision done">
        <p className="eyebrow">
          Answered{showVenture && p.ventures ? ` · ${p.ventures.name}` : ""}
        </p>
        <h3>{p.title}</h3>
        <p>
          You said <strong>{p.answer}</strong>
          {p.answer_note ? `: ${p.answer_note}` : ""}. <span className="muted small">{p.answered_at ? when(p.answered_at) : ""}</span>
        </p>
        <p className="small muted">{p.picked_up_at ? "The team has picked this up." : "On its way to the team."}</p>
        {!p.picked_up_at && (
          <form action={reopenDecision.bind(null, p.id)}>
            <button className="btn quiet" style={{ paddingLeft: 0 }}>Change my answer</button>
          </form>
        )}
      </div>
    );
  }
  return (
    <div className="card ask decision" id={`d-${p.id}`}>
      <p className="eyebrow">
        One thing for you{showVenture && p.ventures ? ` · ${p.ventures.name}` : ""}
      </p>
      <h3 style={{ fontSize: 24 }}>{p.title}</h3>
      {p.body && <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(p.body) }} />}
      {rec >= 0 && rec < options.length && (
        <p className="small recommend">
          <span className="chip">Recommended: {options[rec]}</span>
          {p.why ? ` ${p.why}` : ""}
        </p>
      )}
      <p className="small muted">
        {when(p.created_at)} · {p.cost_aud ? <strong style={{ color: "var(--ink)" }}>{aud(Number(p.cost_aud))}</strong> : "No cost"}
        {p.venture_id && showVenture ? (
          <>
            {" · "}
            <Link href={`/ventures/${p.venture_id}`}>Open the venture</Link>
          </>
        ) : null}
      </p>
      <form className="stack" style={{ gap: 10 }} data-draft={`decision-${p.id}`}>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          {options.map((o, i) => (
            <button key={o} className={i === rec || (rec < 0 && i === 0) ? "btn" : "btn ghost"} formAction={answerDecision.bind(null, p.id, o)}>
              {o}
            </button>
          ))}
        </div>
        <details>
          <summary className="small">Answer in your own words</summary>
          <div className="stack" style={{ gap: 8, marginTop: 8 }}>
            <textarea name="own" rows={3} aria-label="Your answer" placeholder="For example: yes, but only the two cheapest samples" />
            <div>
              <button className="btn ghost" formAction={answerDecision.bind(null, p.id, null)}>Send my answer</button>
            </div>
          </div>
        </details>
      </form>
    </div>
  );
}
