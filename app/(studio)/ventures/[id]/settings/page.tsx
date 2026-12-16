import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOwner } from "@/lib/auth";
import { accentFor } from "@/lib/journey";
import { getConnection } from "@/lib/google/drive";
import { brainstormTagline, checkAlignment, linkDriveFolderFromLink, updateVentureDetails } from "@/app/pathway-actions";
import { unlinkDriveFolder } from "@/app/actions";
import { SubmitButton } from "@/components/SubmitButton";

export const metadata = { title: "Venture settings" };

const LATER: { name: string; why: string; when: string }[] = [
  { name: "Email", why: "Send from this venture's own address and keep every reply here with the work.", when: "Coming in a later update" },
  { name: "Instagram", why: "Plan, approve and post content, and see what's working.", when: "Coming in a later update" },
  { name: "Facebook Page", why: "Post to the venture's Page alongside Instagram.", when: "Coming in a later update" },
  { name: "Pinterest", why: "Bring a mood board in so the brand expert can read it.", when: "Coming in a later update" },
  { name: "Canva", why: "Fill your brand templates and save the designs to Drive.", when: "Coming in a later update" },
  { name: "Google Sheets", why: "Live financial models the Numbers expert builds and updates.", when: "Coming next" },
  { name: "Google Calendar", why: "Meetings, deadlines and launch dates on your calendar.", when: "Coming next" },
];

/** Settings for one venture: its details, its pathway, its Drive folder and the apps it connects to. */
export default async function VentureSettings({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { id } = await params;
  const { saved } = await searchParams;
  const { supabase } = await requireOwner();
  const { data: v } = await supabase.from("ventures").select("*").eq("id", id).maybeSingle();
  if (!v) notFound();
  const google = await getConnection();
  const status: string = v.pathway_status ?? "none";

  return (
    <div className="stack" style={{ gap: 32, maxWidth: 860 }}>
      <section className="stack" style={{ gap: 8 }}>
        <h2>Settings for {v.name}</h2>
        <p className="muted">What belongs to this venture: its details, its plan, its files and the apps it uses.</p>
        {saved && <p className="small" style={{ color: "var(--accent)" }}>Saved.</p>}
      </section>

      <form action={updateVentureDetails.bind(null, id)} className="card stack">
        <h3>Details</h3>
        <label>
          Name
          <input name="name" required defaultValue={v.name} />
        </label>
        <label>
          One line about it
          <input name="one_liner" defaultValue={v.one_liner ?? ""} />
        </label>
        <label style={{ maxWidth: 260 }}>
          Colour for this venture&apos;s site
          <input name="brand_color" type="color" defaultValue={accentFor(v)} style={{ height: 48, padding: 4 }} />
        </label>
        <div>
          <SubmitButton>Save details</SubmitButton>
        </div>
      </form>

      <section className="card stack">
        <h3>Keep it on track</h3>
        <p className="muted" style={{ margin: 0 }}>
          Your PM checks each week that the name, tagline, what this site shows and the pathway steps still match where things are up to, and whenever the direction changes. Ask for fresh tagline ideas or a check any time.
        </p>
        <div className="row" style={{ gap: 10 }}>
          <form action={brainstormTagline.bind(null, id)}>
            <SubmitButton pending="Asking…" className="btn">
              Brainstorm the tagline
            </SubmitButton>
          </form>
          <form action={checkAlignment.bind(null, id)}>
            <SubmitButton pending="Asking…" className="btn ghost">
              Check everything is aligned
            </SubmitButton>
          </form>
        </div>
      </section>

      <section className="card stack">
        <h3>Pathway</h3>
        <p className="muted" style={{ margin: 0 }}>
          {status === "live"
            ? "The pathway is set. Revise it whenever the venture changes: update your answers and your PM redrafts it, keeping every tick."
            : status === "proposed"
              ? "Your PM has a plan ready for you to look over."
              : status === "drafting"
                ? "Your PM is drafting the plan now."
                : "Answer eight quick questions and your PM plans the parts of this venture and the steps in each."}
        </p>
        <div>
          <Link className="btn" href={`/ventures/${id}/plan${status === "live" ? "?edit=1" : ""}`}>
            {status === "live" ? "Revise the plan" : status === "proposed" ? "Look over the plan" : status === "drafting" ? "See progress" : "Plan the pathway"}
          </Link>
        </div>
      </section>

      <section id="drive" className="card stack">
        <h3>Google Drive folder</h3>
        {!google ? (
          <p className="muted" style={{ margin: 0 }}>
            Connect Google Drive once in <Link href="/settings#drive">Studio settings</Link>, then choose this venture&apos;s folder here.
          </p>
        ) : v.drive_folder_id ? (
          <>
            <p style={{ margin: 0 }}>
              Linked to <strong>{v.drive_folder_name ?? "a Drive folder"}</strong>. Everyone with access to the folder can add, edit and delete there; the PM can read, add and edit.
            </p>
            <div className="row" style={{ gap: 10 }}>
              <a className="btn" href={`https://drive.google.com/drive/folders/${v.drive_folder_id}`} target="_blank" rel="noreferrer">
                Open in Google Drive
              </a>
              <Link className="btn ghost" href={`/ventures/${id}/files/drive`}>
                Choose a different folder
              </Link>
              <form action={unlinkDriveFolder.bind(null, id)}>
                <button className="btn quiet" style={{ color: "var(--muted)" }}>
                  Unlink
                </button>
              </form>
            </div>
          </>
        ) : (
          <div className="row" style={{ gap: 10 }}>
            <Link className="btn" href={`/ventures/${id}/files/drive`}>
              Choose or create a folder
            </Link>
          </div>
        )}
        {google && (
          <form action={linkDriveFolderFromLink.bind(null, id)} className="stack" style={{ gap: 8, borderTop: "1px solid var(--line)", paddingTop: 14 }}>
            <label htmlFor="folder-link">Use someone else&apos;s folder</label>
            <span className="small muted">
              Ask them to share the folder with {google.email} as an Editor, then paste the folder&apos;s link here.
            </span>
            <div className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
              <input id="folder-link" name="link" required placeholder="https://drive.google.com/drive/folders/…" />
              <SubmitButton pending="Linking…">Link it</SubmitButton>
            </div>
          </form>
        )}
      </section>

      <section className="stack" style={{ gap: 12 }}>
        <h3 className="section-title">Connected apps</h3>
        <div className="conn">
          <div className="card">
            <strong>Google Drive</strong>
            <span className="small muted">{v.drive_folder_id ? `Connected: ${v.drive_folder_name ?? "folder linked"}` : google ? "Choose a folder above" : "Connect in Studio settings"}</span>
          </div>
          {LATER.map((c) => (
            <div key={c.name} className="card">
              <strong>{c.name}</strong>
              <span className="small muted">{c.why}</span>
              <span className="chip" style={{ alignSelf: "flex-start" }}>{c.when}</span>
            </div>
          ))}
        </div>
        <p className="small muted">
          Who on the team can use each part of this venture is set per person in <Link href="/manage">People</Link>.
        </p>
      </section>
    </div>
  );
}
