import Link from "next/link";
import { requireOwner } from "@/lib/auth";
import { EXPERTS } from "@/lib/pathway";

export const metadata = { title: "Experts" };

/** The Experts room: every AI expert in the Studio, what they lead and their playbook. */
export default async function Experts() {
  const { supabase } = await requireOwner();
  const [{ data: mods }, { data: ventures }, notesRes, usageRes] = await Promise.all([
    supabase.from("pathway_modules").select("venture_id,expert"),
    supabase.from("ventures").select("id,name").neq("status", "archived"),
    supabase.from("expert_notes").select("expert"),
    supabase.from("ai_usage").select("purpose").like("purpose", "specialist:%"),
  ]);
  const vname = new Map((ventures ?? []).map((v) => [v.id, v.name]));
  const leads = new Map<string, Set<string>>();
  for (const m of mods ?? []) if (m.expert && vname.has(m.venture_id)) leads.set(m.expert, (leads.get(m.expert) ?? new Set()).add(m.venture_id));
  const notes = new Map<string, number>();
  for (const n of (notesRes.error ? [] : notesRes.data) ?? []) notes.set(n.expert, (notes.get(n.expert) ?? 0) + 1);
  const calls = new Map<string, number>();
  for (const u of usageRes.data ?? []) {
    const k = u.purpose.slice("specialist:".length);
    calls.set(k, (calls.get(k) ?? 0) + 1);
  }
  const keys = Object.keys(EXPERTS);
  const active = (k: string) => k === "pm" || (leads.get(k)?.size ?? 0) > 0 || (calls.get(k) ?? 0) > 0;
  const onboard = keys.filter(active);
  const onCall = keys.filter((k) => !active(k));

  const Card = ({ k }: { k: string }) => {
    const e = EXPERTS[k];
    const vs = [...(leads.get(k) ?? [])].map((id) => vname.get(id)!);
    return (
      <Link href={`/experts/${k}`} className="person expert-card">
        <span className="av" style={{ background: e.color }}>{e.short}</span>
        <span>
          <b>{e.name}</b>
          <span className="sub">{e.angle}</span>
          <span className="sub" style={{ marginTop: 6 }}>
            {k === "pm"
              ? "Runs every venture"
              : vs.length
                ? `Leads parts of ${vs.join(", ")}`
                : calls.get(k)
                  ? `Consulted ${calls.get(k)} ${calls.get(k) === 1 ? "time" : "times"}`
                  : "Ready when a venture needs them"}
            {notes.get(k) ? ` · ${notes.get(k)} playbook ${notes.get(k) === 1 ? "note" : "notes"}` : ""}
          </span>
        </span>
      </Link>
    );
  };

  return (
    <div className="stack" style={{ gap: 32 }}>
      <section className="stack" style={{ gap: 10 }}>
        <p className="eyebrow">Studio</p>
        <h1>Your experts</h1>
        <p className="lede">
          Every venture&apos;s PM calls on these experts. Talk with any of them here to understand their approach, test an idea, and settle guidance that they bring to one venture, a few, or all of them.
        </p>
      </section>
      <section className="stack" style={{ gap: 14 }}>
        <h2 className="section-title">Working on your ventures</h2>
        <div className="people">
          {onboard.map((k) => (
            <Card key={k} k={k} />
          ))}
        </div>
      </section>
      {onCall.length > 0 && (
        <section className="stack" style={{ gap: 14 }}>
          <h2 className="section-title">On call</h2>
          <div className="people">
            {onCall.map((k) => (
              <Card key={k} k={k} />
            ))}
          </div>
        </section>
      )}
      <p className="small muted">Each message to an expert costs about 2 to 3 US cents.</p>
    </div>
  );
}
