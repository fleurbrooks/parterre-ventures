import { requireProfile } from "@/lib/auth";
import { aud, when } from "@/lib/format";
import { ApprovalCard, type Approval } from "@/components/ApprovalCard";

export const metadata = { title: "Approvals" };
export const maxDuration = 300;

export default async function Approvals() {
  const { supabase, profile } = await requireProfile();
  const [{ data: pending }, { data: decided }] = await Promise.all([
    supabase
      .from("approvals")
      .select("*,ventures(name),proposer:proposed_by(full_name,email)")
      .eq("status", "pending")
      .order("created_at"),
    supabase
      .from("approvals")
      .select("id,title,status,est_cost_aud,decided_at,decision_note,ventures(name)")
      .neq("status", "pending")
      .order("decided_at", { ascending: false })
      .limit(30),
  ]);
  const { data: mine } = await supabase.from("venture_members").select("venture_id,permissions").eq("user_id", profile.id);
  const approverOf = new Set((mine ?? []).filter((m) => (m.permissions as Record<string, string>)?.approvals === "edit").map((m) => m.venture_id));
  return (
    <>
      <div className="stack" style={{ gap: 4 }}>
        <p className="eyebrow">Approvals</p>
        <h1>{pending?.length ? `${pending.length} waiting` : "Nothing waiting"}</h1>
        <p className="muted">Spending, publishing, contacting anyone outside and changing access wait here until they're approved. Work carries on meanwhile.</p>
      </div>
      <div className="grid">
        {(pending as Approval[] | null)?.map((a) => <ApprovalCard key={a.id} a={a} canDecide={profile.is_owner || approverOf.has((a as unknown as { venture_id: string }).venture_id)} />)}
      </div>
      {!!decided?.length && (
        <section className="card">
          <h2>Decided</h2>
          <div className="list">
            {decided.map((a) => (
              <div key={a.id} className="small">
                <span>
                  <strong>{a.status === "approved" ? "Approved" : a.status === "declined" ? "Declined" : "Question"}</strong>: {a.title}
                  {(a.ventures as unknown as { name: string } | null)?.name ? ` · ${(a.ventures as unknown as { name: string }).name}` : ""}
                  {a.est_cost_aud ? ` · ${aud(Number(a.est_cost_aud))}` : ""}
                  {a.decision_note ? ` · "${a.decision_note}"` : ""}
                </span>
                <span className="muted">{a.decided_at ? when(a.decided_at) : ""}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
