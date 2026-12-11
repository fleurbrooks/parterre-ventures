import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { loadPathway, done } from "@/lib/pathway";
import { createChecklist } from "@/app/pathway-actions";
import { SubmitButton } from "@/components/SubmitButton";

export const metadata = { title: "Checklists" };

type List = { id: string; title: string; note: string | null; items: { text: string; done: boolean }[] };

/** Checklists to tick online or print: the PM's and your own, plus every part of the pathway. */
export default async function Checklists({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile } = await requireProfile();
  const access = await ventureAccess(supabase, profile, id);
  if (!access.can("tasks", "view")) notFound();
  const [res, modules] = await Promise.all([
    supabase.from("checklists").select("id,title,note,items").eq("venture_id", id).order("created_at", { ascending: false }),
    loadPathway(supabase, id),
  ]);
  const lists = ((res.error ? [] : res.data) ?? []) as List[];
  const canMake = access.can("tasks", "edit");

  return (
    <div className="stack" style={{ gap: 32 }}>
      <section className="stack" style={{ gap: 8 }}>
        <h2>Checklists</h2>
        <p className="muted">Tick them off here or print them for the day. Your PM adds one whenever a job has lots of little parts.</p>
      </section>

      <section className="stack" style={{ gap: 0 }}>
        <h3 className="section-title">Checklists</h3>
        <div className="rows">
          {lists.length === 0 && <p className="muted" style={{ paddingTop: 12 }}>None yet. Make one below, or ask your PM for one (for example, a launch-day checklist).</p>}
          {lists.map((l) => {
            const d = l.items.filter((i) => i.done).length;
            return (
              <Link key={l.id} href={`/ventures/${id}/checklists/${l.id}`}>
                <span>
                  {l.title}
                  {l.note && <span className="sub">{l.note}</span>}
                </span>
                <span className="meta">
                  {d} of {l.items.length}
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {modules.length > 0 && (
        <section className="stack" style={{ gap: 0 }}>
          <h3 className="section-title">Each part of your pathway</h3>
          <div className="rows">
            {modules.map((m) => (
              <Link key={m.id} href={`/ventures/${id}/pathway/${m.id}`}>
                <span>{m.title}</span>
                <span className="meta">
                  {done(m)} of {m.steps.length}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {canMake && (
        <form action={createChecklist.bind(null, id)} className="card stack" style={{ maxWidth: 720 }}>
          <h3>Make a checklist</h3>
          <label>
            Name
            <input name="title" required placeholder="For example: Market stall pack-up" />
          </label>
          <label>
            Items, one per line
            <textarea name="items" rows={6} required placeholder={"Float and card reader\nTable cloth\nPrice cards"} />
          </label>
          <div>
            <SubmitButton pending="Saving…">Save checklist</SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}
