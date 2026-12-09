import { decideApproval } from "@/app/actions";
import { aud, when } from "@/lib/format";

export interface Approval {
  id: string;
  title: string;
  detail: string | null;
  est_cost_aud: number | null;
  consequences: string | null;
  proposed_by_type: string;
  created_at: string;
  ventures?: { name: string } | null;
  proposer?: { full_name: string | null; email: string } | null;
}

export function ApprovalCard({ a, canDecide, eyebrow }: { a: Approval; canDecide: boolean; eyebrow?: string }) {
  const who = a.proposed_by_type === "pm" ? "the Project Manager" : (a.proposer?.full_name ?? a.proposer?.email ?? "a collaborator");
  return (
    <div className="card ask">
      <p className="eyebrow">
        {eyebrow ?? (canDecide ? "One thing for you" : "Proposed")}
        {a.ventures ? ` · ${a.ventures.name}` : ""}
      </p>
      <h3 style={{ fontSize: 26 }}>{a.title}</h3>
      {a.detail && <p style={{ whiteSpace: "pre-wrap" }}>{a.detail}</p>}
      {a.consequences && <p className="small">{a.consequences}</p>}
      <p className="small muted">
        From {who}, {when(a.created_at)}. {a.est_cost_aud ? <strong style={{ color: "var(--ink)" }}>{aud(Number(a.est_cost_aud))}</strong> : "No cost"}
      </p>
      {canDecide && (
        <form className="stack" style={{ gap: 10 }}>
          <input name="note" placeholder="Add a note (optional)" aria-label="Note" />
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" formAction={decideApproval.bind(null, a.id, "approved")}>Approve</button>
            <button className="btn ghost" formAction={decideApproval.bind(null, a.id, "question")}>Talk it through</button>
            <button className="btn quiet" formAction={decideApproval.bind(null, a.id, "declined")}>Not now</button>
          </div>
          <p className="small muted">Work carries on either way.</p>
        </form>
      )}
    </div>
  );
}
