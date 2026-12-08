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

export function ApprovalCard({ a, isOwner }: { a: Approval; isOwner: boolean }) {
  const who = a.proposed_by_type === "pm" ? "Project Manager" : (a.proposer?.full_name ?? a.proposer?.email ?? "A collaborator");
  return (
    <div className="card gate">
      <p className="eyebrow">Needs Fleur&apos;s approval{a.ventures ? ` · ${a.ventures.name}` : ""}</p>
      <h3>{a.title}</h3>
      {a.detail && <p style={{ whiteSpace: "pre-wrap" }}>{a.detail}</p>}
      <p className="small muted">
        Proposed by {who}, {when(a.created_at)}.{" "}
        {a.est_cost_aud ? <strong style={{ color: "var(--ink)" }}>Cost {aud(Number(a.est_cost_aud))}.</strong> : "No cost."}
      </p>
      {a.consequences && <p className="small">{a.consequences}</p>}
      {isOwner ? (
        <form className="stack" style={{ gap: 8 }}>
          <input name="note" placeholder="Note or question (optional)" aria-label="Note or question" />
          <div className="row">
            <button className="btn" formAction={decideApproval.bind(null, a.id, "approved")}>Approve</button>
            <button className="btn ghost" formAction={decideApproval.bind(null, a.id, "question")}>Ask a question</button>
            <button className="btn ghost" formAction={decideApproval.bind(null, a.id, "declined")}>Decline</button>
          </div>
        </form>
      ) : (
        <p className="small muted">Waiting for Fleur.</p>
      )}
    </div>
  );
}
