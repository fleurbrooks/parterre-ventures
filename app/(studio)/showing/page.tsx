import Link from "next/link";
import { requireOwner } from "@/lib/auth";
import { accentFor } from "@/lib/journey";
import { hiddenVentureIds } from "@/lib/hidden";
import { saveShowing, showEverything } from "@/app/hide-actions";
import { SubmitButton } from "@/components/SubmitButton";

export const metadata = { title: "Choose what shows" };

/** Owner-only: pick which ventures appear on the Studio home, the site menu and the Inbox. */
export default async function Showing({ searchParams }: { searchParams: Promise<{ saved?: string; problem?: string }> }) {
  const { saved, problem } = await searchParams;
  const { supabase, profile } = await requireOwner();
  const [{ data }, hidden] = await Promise.all([
    supabase.from("ventures").select("id,name,one_liner,brand_color,status").neq("status", "archived").order("created_at"),
    hiddenVentureIds(profile.is_owner),
  ]);
  const ventures = data ?? [];

  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <p className="eyebrow">The Studio</p>
        <h1>Choose what shows</h1>
        <p className="lede">
          Showing someone your screen? Switch off any venture and it leaves your Studio home, the site menu and the Inbox until you switch it back on.
          Its work carries on as usual, and anyone working on it still sees it.
        </p>
      </div>

      {problem && (
        <div className="card wash">
          <p className="note">This needs one small database update first. Once it&apos;s run, your choices will save here.</p>
        </div>
      )}

      {ventures.length === 0 ? (
        <p className="muted">Your ventures will appear here.</p>
      ) : (
        <form action={saveShowing} className="stack" style={{ gap: 20 }} data-nodraft>
          <div className="rows">
            {ventures.map((v) => (
              <label key={v.id} className="switch-row" style={{ ["--accent" as string]: accentFor(v) }}>
                <input type="hidden" name="all" value={v.id} />
                <span className="swatch" />
                <span>
                  {v.name}
                  <span className="sub">{hidden.has(v.id) ? "Hidden" : v.one_liner ?? "Showing"}</span>
                </span>
                <Link href={`/ventures/${v.id}/settings`} className="small" style={{ marginLeft: "auto" }}>
                  Rename
                </Link>
                <input type="checkbox" role="switch" className="switch" name="show" value={v.id} defaultChecked={!hidden.has(v.id)} aria-label={`Show ${v.name}`} />
              </label>
            ))}
          </div>
          <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
            <SubmitButton pending="Saving…">Save</SubmitButton>
            {hidden.size > 0 && (
              <button className="btn quiet" formAction={showEverything}>
                Show everything again
              </button>
            )}
            {saved && <span className="small muted">Saved. <Link href="/">Back to the Studio</Link></span>}
          </div>
        </form>
      )}
    </>
  );
}
