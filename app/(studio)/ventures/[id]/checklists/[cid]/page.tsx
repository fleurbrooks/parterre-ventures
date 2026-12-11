import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { deleteChecklist, toggleChecklistItem } from "@/app/pathway-actions";
import { StepTick } from "@/components/Pathway";
import { PrintButton } from "@/components/PrintButton";

/** One checklist: tick online, or print a clean page with empty boxes. */
export default async function Checklist({ params }: { params: Promise<{ id: string; cid: string }> }) {
  const { id, cid } = await params;
  const { supabase, profile } = await requireProfile();
  const access = await ventureAccess(supabase, profile, id);
  if (!access.can("tasks", "view")) notFound();
  const { data: c } = await supabase.from("checklists").select("id,title,note,items").eq("id", cid).eq("venture_id", id).maybeSingle();
  if (!c) notFound();
  const items = (c.items ?? []) as { text: string; done: boolean }[];
  const canTick = access.can("tasks", "edit");
  const d = items.filter((i) => i.done).length;

  return (
    <div className="stack" style={{ gap: 20, maxWidth: 760 }}>
      <p className="small no-print">
        <Link href={`/ventures/${id}/checklists`}>All checklists</Link>
      </p>
      <section className="stack" style={{ gap: 8 }}>
        <h2>{c.title}</h2>
        {c.note && <p className="muted">{c.note}</p>}
        <p className="small muted no-print">
          {d} of {items.length} done
        </p>
      </section>
      <ul className="checklist">
        {items.map((it, i) => (
          <li key={i} className={it.done ? "on" : undefined}>
            {canTick ? (
              <form action={toggleChecklistItem.bind(null, id, c.id, i)}>
                <button aria-pressed={it.done}>
                  <StepTick on={it.done} />
                  <span>{it.text}</span>
                </button>
              </form>
            ) : (
              <span className="static">
                <StepTick on={it.done} />
                <span>{it.text}</span>
              </span>
            )}
          </li>
        ))}
      </ul>
      <div className="row no-print" style={{ gap: 10 }}>
        <PrintButton />
        {access.isOwner && (
          <form action={deleteChecklist.bind(null, id, c.id)}>
            <button className="btn quiet" style={{ color: "var(--muted)" }}>
              Delete this checklist
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
