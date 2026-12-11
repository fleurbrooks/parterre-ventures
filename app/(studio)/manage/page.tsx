import Link from "next/link";
import { requireOwner } from "@/lib/auth";
import { accentFor } from "@/lib/journey";
import { deleteVenture, renameVenture, setVentureStatus } from "@/app/actions";
import { BriefForm } from "@/components/BriefForm";
import { SubmitButton } from "@/components/SubmitButton";

export const metadata = { title: "Manage ventures" };
export const maxDuration = 300;

type V = { id: string; name: string; one_liner: string | null; original_idea: string; status: string; brand_color: string | null };

const STATUS: Record<string, string> = { idea: "Starting", pitching: "Starting", active: "Active", paused: "Paused", archived: "Archived" };

export default async function Manage({ searchParams }: { searchParams: Promise<{ deleted?: string; problem?: string; v?: string }> }) {
  const { deleted, problem, v: problemId } = await searchParams;
  const { supabase } = await requireOwner();
  const [{ data }, { data: files }] = await Promise.all([
    supabase.from("ventures").select("id,name,one_liner,original_idea,status,brand_color").order("created_at"),
    supabase.from("venture_files").select("venture_id"),
  ]);
  const ventures = (data ?? []) as V[];
  const fileCount = new Map<string, number>();
  for (const f of files ?? []) fileCount.set(f.venture_id, (fileCount.get(f.venture_id) ?? 0) + 1);
  const live = ventures.filter((v) => v.status !== "archived");
  const archived = ventures.filter((v) => v.status === "archived");

  const card = (v: V) => {
    const n = fileCount.get(v.id) ?? 0;
    return (
      <article key={v.id} id={`v-${v.id}`} className="card manage-card" style={{ ["--accent" as string]: accentFor(v) }}>
        <div className="spread">
          <div className="stack" style={{ gap: 4 }}>
            <h3 className="row" style={{ gap: 10, fontSize: 24, fontWeight: 500 }}>
              <span className="swatch" />
              <Link href={`/ventures/${v.id}`} style={{ textDecoration: "none", color: "inherit" }}>{v.name}</Link>
            </h3>
            {v.one_liner && <p className="small muted">{v.one_liner}</p>}
          </div>
          <span className="pill">{STATUS[v.status] ?? v.status}</span>
        </div>

        <details className="manage-option">
          <summary>Rename</summary>
          <form action={renameVenture.bind(null, v.id)} className="stack" style={{ marginTop: 14 }}>
            <label>
              Name
              <input name="name" required defaultValue={v.name} />
            </label>
            <label>
              One-line description
              <input name="one_liner" defaultValue={v.one_liner ?? ""} />
            </label>
            <div>
              <SubmitButton pending="Saving…">Save</SubmitButton>
            </div>
          </form>
        </details>

        {v.status !== "archived" && (
          <details className="manage-option">
            <summary>Update the brief</summary>
            <div className="stack" style={{ marginTop: 14 }}>
              <p className="small muted">Add new details, direction or files. Everything done so far stays, and the Project Manager adjusts the plan to match.</p>
              <BriefForm mode="update" ventureId={v.id} />
            </div>
          </details>
        )}

        <details className="manage-option">
          <summary>Restart with a new brief</summary>
          <div className="stack" style={{ marginTop: 14 }}>
            <p className="small muted">
              The Project Manager starts again from your new brief and writes a fresh pitch. Its steps, conversation and suggestions are cleared.
              {n > 0 ? ` Its ${n} ${n === 1 ? "file and link stays" : "files and links stay"}, and the Project Manager reads ${n === 1 ? "it" : "them"} again.` : ""}
            </p>
            <details className="small muted">
              <summary style={{ cursor: "pointer" }}>See the current brief</summary>
              <p style={{ whiteSpace: "pre-wrap", marginTop: 8 }}>{v.original_idea}</p>
            </details>
            <BriefForm mode="restart" ventureId={v.id} ventureName={v.name} />
          </div>
        </details>

        <form className="row" style={{ gap: 6 }}>
          {v.status === "archived" ? (
            <button className="btn ghost" formAction={setVentureStatus.bind(null, v.id, "active")}>Restore</button>
          ) : (
            <>
              {v.status === "paused" ? (
                <button className="btn ghost" formAction={setVentureStatus.bind(null, v.id, "active")}>Resume</button>
              ) : (
                <button className="btn ghost" formAction={setVentureStatus.bind(null, v.id, "paused")}>Pause</button>
              )}
              <button className="btn ghost" formAction={setVentureStatus.bind(null, v.id, "archived")}>Archive</button>
            </>
          )}
        </form>

        <details className="manage-option danger" open={problem === "confirm" && problemId === v.id}>
          <summary>Delete for good</summary>
          <form action={deleteVenture.bind(null, v.id)} className="stack" style={{ marginTop: 14 }}>
            <p className="small">
              This removes {v.name} completely: its steps, conversation, documents{n > 0 ? `, and ${n} uploaded ${n === 1 ? "file or link" : "files and links"}` : ""}. It can&apos;t be undone. To keep it out of sight but restorable, archive it instead.
            </p>
            {problem === "confirm" && problemId === v.id && <p className="small" style={{ color: "var(--alert)" }}>The name didn&apos;t match, so nothing was deleted.</p>}
            <label>
              Type <strong>{v.name}</strong> to confirm
              <input name="confirm" required autoComplete="off" data-nodraft="" />
            </label>
            <div>
              <SubmitButton className="btn terra" pending="Deleting…">Delete {v.name}</SubmitButton>
            </div>
          </form>
        </details>
      </article>
    );
  };

  return (
    <div className="stack" style={{ gap: 36, maxWidth: 820 }}>
      <div className="stack" style={{ gap: 10 }}>
        <Link href="/" className="small" style={{ color: "var(--muted)" }}>← Studio</Link>
        <h1 style={{ fontSize: "clamp(32px, 4vw, 44px)" }}>Manage ventures</h1>
        <p className="lede muted">Start one again from a new brief, pause or archive it, or delete it for good.</p>
      </div>
      {deleted && (
        <div className="card sent-note" role="status">
          <p>{deleted} has been deleted.</p>
        </div>
      )}
      <section className="stack" style={{ gap: 16 }}>
        {live.map(card)}
        {live.length === 0 && <p className="muted">No ventures yet.</p>}
      </section>
      {archived.length > 0 && (
        <section className="stack" style={{ gap: 16 }} aria-labelledby="archived">
          <h2 id="archived" className="section-title">Archived</h2>
          {archived.map(card)}
        </section>
      )}
    </div>
  );
}
