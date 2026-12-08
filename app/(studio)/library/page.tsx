import { requireOwner } from "@/lib/auth";
import { decideLesson } from "@/app/actions";

export const metadata = { title: "Library" };

export default async function Library() {
  const { supabase } = await requireOwner();
  const { data: items } = await supabase.from("library_items").select("*").order("created_at", { ascending: false });
  const suggested = (items ?? []).filter((i) => !i.approved);
  const approved = (items ?? []).filter((i) => i.approved);
  return (
    <>
      <div className="stack" style={{ gap: 4 }}>
        <p className="eyebrow">Studio library</p>
        <h1>Lessons shared across ventures</h1>
        <p className="muted">Project Managers suggest lessons with names, prices and private detail removed. Approved lessons are offered to every venture&apos;s Project Manager.</p>
      </div>
      {suggested.length > 0 && (
        <section className="stack">
          <h2>Suggested</h2>
          <div className="grid">
            {suggested.map((l) => (
              <div key={l.id} className="card">
                <h3>{l.title}</h3>
                <p style={{ whiteSpace: "pre-wrap" }}>{l.body}</p>
                {l.source_note && <p className="small muted">From: {l.source_note}</p>}
                <form className="row">
                  <button className="btn" formAction={decideLesson.bind(null, l.id, true)}>Add to library</button>
                  <button className="btn ghost" formAction={decideLesson.bind(null, l.id, false)}>Discard</button>
                </form>
              </div>
            ))}
          </div>
        </section>
      )}
      <section className="stack">
        <h2>In the library</h2>
        {approved.length === 0 ? (
          <p className="muted">Nothing yet.</p>
        ) : (
          <div className="grid">
            {approved.map((l) => (
              <div key={l.id} className="card">
                <h3>{l.title}</h3>
                <p style={{ whiteSpace: "pre-wrap" }}>{l.body}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
