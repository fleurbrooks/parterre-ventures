import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { when } from "@/lib/format";
import { addLink, removeFile, unlinkDriveFolder } from "@/app/actions";
import { getConnection, kindLabel, listChildren, type DriveItem } from "@/lib/google/drive";
import Link from "next/link";
import { AutoRefresh } from "@/components/AutoRefresh";
import { SubmitButton } from "@/components/SubmitButton";
import { Uploader } from "@/components/Uploader";

type FileRow = {
  id: string;
  kind: "file" | "link";
  name: string;
  url: string | null;
  storage_path: string | null;
  mime: string | null;
  note: string | null;
  summary: string | null;
  added_by: string | null;
  created_at: string;
  profiles: { full_name: string | null; email: string } | null;
};

function extOf(name: string) {
  return (name.split(".").pop() ?? "file").slice(0, 5);
}

export default async function Files({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile } = await requireProfile();
  const access = await ventureAccess(supabase, profile, id);
  if (!access.can("deliverables", "view")) notFound();
  const canAdd = access.can("conversation", "edit");

  const { data } = await supabase
    .from("venture_files")
    .select("id,kind,name,url,storage_path,mime,note,summary,added_by,created_at,profiles:added_by(full_name,email)")
    .eq("venture_id", id)
    .order("created_at", { ascending: false });
  const rows = (data ?? []) as unknown as FileRow[];
  const files = rows.filter((r) => r.kind === "file");
  const links = rows.filter((r) => r.kind === "link");

  // Short-lived private links, checked against the person's access.
  const paths = files.map((f) => f.storage_path!).filter(Boolean);
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data: urls } = await supabase.storage.from("venture-files").createSignedUrls(paths, 3600);
    for (const u of urls ?? []) if (u.path && u.signedUrl) signed.set(u.path, u.signedUrl);
  }
  // Google Drive: the venture's linked folder, if any.
  const { data: v } = await supabase.from("ventures").select("drive_folder_id,drive_folder_name").eq("id", id).maybeSingle();
  const google = await getConnection();
  let driveItems: DriveItem[] | null = null;
  let driveProblem = false;
  if (google && v?.drive_folder_id) {
    try {
      driveItems = await listChildren(v.drive_folder_id);
    } catch {
      driveProblem = true;
    }
  }
  const showDrive = access.isOwner || (google && v?.drive_folder_id && driveItems);

  const reading = files.some((f) => !f.summary && Date.now() - new Date(f.created_at).getTime() < 5 * 60_000);

  return (
    <>
      <AutoRefresh active={reading} />
      {canAdd && (
        <div className="two">
          <section className="stack" aria-labelledby="add-files">
            <h2 id="add-files" className="section-title">Add documents and images</h2>
            <Uploader ventureId={id} />
          </section>
          <section className="stack" aria-labelledby="add-link">
            <h2 id="add-link" className="section-title">Save a reference link</h2>
            <form action={addLink.bind(null, id)} className="card stack">
              <label>
                Web address
                <input name="url" required placeholder="https://" inputMode="url" />
              </label>
              <label>
                Why it's useful (optional)
                <input name="note" placeholder="Competitor, supplier, inspiration…" />
              </label>
              <div>
                <SubmitButton>Save link</SubmitButton>
              </div>
            </form>
          </section>
        </div>
      )}

      {showDrive && (
        <section className="stack" style={{ gap: 0 }} aria-labelledby="drive" id="drive">
          <h2 id="drive" className="section-title">
            Google Drive{v?.drive_folder_name ? ` · ${v.drive_folder_name}` : ""}
          </h2>
          {!google ? (
            <p className="muted" style={{ paddingTop: 12 }}>
              Connect Google Drive in <Link href="/settings#drive">Settings</Link> to give this venture a Drive folder its Project Manager can read, add to and edit.
            </p>
          ) : !v?.drive_folder_id ? (
            <div className="row" style={{ paddingTop: 12, alignItems: "center" }}>
              <p className="muted" style={{ margin: 0 }}>Choose a Drive folder for this venture. Its Project Manager will read, add and edit files there.</p>
              <Link className="btn" href={`/ventures/${id}/files/drive`}>
                Choose a folder
              </Link>
            </div>
          ) : (
            <>
              <div className="rows">
                {driveProblem && <p className="muted" style={{ paddingTop: 12 }}>The Drive folder can&apos;t be opened right now. It may have been moved or the connection needs renewing in Settings.</p>}
                {driveItems && driveItems.length === 0 && <p className="muted" style={{ paddingTop: 12 }}>The folder is empty. Files your Project Manager creates will appear here.</p>}
                {(driveItems ?? []).slice(0, 50).map((d) => (
                  <a key={d.id} href={d.webViewLink ?? "#"} target="_blank" rel="noreferrer">
                    <span>
                      {d.name}
                      <span className="sub">{kindLabel(d.mimeType)}</span>
                    </span>
                    {d.modifiedTime && <span className="meta">{when(d.modifiedTime)}</span>}
                  </a>
                ))}
              </div>
              {access.isOwner && (
                <form className="row" style={{ paddingTop: 12 }}>
                  <a className="btn ghost" href={`https://drive.google.com/drive/folders/${v.drive_folder_id}`} target="_blank" rel="noreferrer">
                    Open in Drive
                  </a>
                  <Link className="btn ghost" href={`/ventures/${id}/files/drive`}>
                    Change folder
                  </Link>
                  <button className="btn quiet" formAction={unlinkDriveFolder.bind(null, id)}>
                    Unlink
                  </button>
                </form>
              )}
            </>
          )}
        </section>
      )}

      <section className="stack" style={{ gap: 14 }} aria-labelledby="files">
        <h2 id="files" className="section-title">Files</h2>
        {files.length === 0 ? (
          <p className="muted">Documents and images you add appear here. Your Project Manager reads each one.</p>
        ) : (
          <div className="files-grid">
            {files.map((f) => {
              const href = f.storage_path ? signed.get(f.storage_path) : undefined;
              const isImage = f.mime?.startsWith("image/");
              return (
                <article key={f.id} className="file-card">
                  <a href={href} target="_blank" rel="noreferrer" className="thumb" aria-label={`Open ${f.name}`}>
                    {isImage && href ? <img src={href} alt={f.note ?? f.name} /> : extOf(f.name)}
                  </a>
                  <div className="body">
                    <a href={href} target="_blank" rel="noreferrer" className="name">
                      {f.name}
                    </a>
                    {f.note && <p>{f.note}</p>}
                    <p className="took">{f.summary ?? "Your Project Manager is reading this…"}</p>
                    <p className="small muted">
                      {f.profiles?.full_name ?? f.profiles?.email ?? "Someone"} · {when(f.created_at)}
                    </p>
                    {(profile.is_owner || f.added_by === profile.id) && (
                      <form>
                        <button className="btn quiet" style={{ padding: "4px 0", minHeight: 32, fontSize: 13, color: "var(--muted)" }} formAction={removeFile.bind(null, f.id)}>
                          Remove
                        </button>
                      </form>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="stack" style={{ gap: 0 }} aria-labelledby="links">
        <h2 id="links" className="section-title">Reference links</h2>
        <div className="rows">
          {links.length === 0 && <p className="muted" style={{ paddingTop: 12 }}>Websites, competitors, suppliers and inspiration you save appear here.</p>}
          {links.map((l) => (
            <div key={l.id}>
              <span>
                <a href={l.url ?? "#"} target="_blank" rel="noreferrer">
                  {l.name}
                </a>
                {l.note && <span className="sub">{l.note}</span>}
              </span>
              <span className="meta">{when(l.created_at)}</span>
              {(profile.is_owner || l.added_by === profile.id) && (
                <form>
                  <button className="btn quiet" style={{ padding: "4px 6px", minHeight: 32, fontSize: 13, color: "var(--muted)" }} formAction={removeFile.bind(null, l.id)}>
                    Remove
                  </button>
                </form>
              )}
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
