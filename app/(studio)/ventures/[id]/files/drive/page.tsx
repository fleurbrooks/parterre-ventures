import Link from "next/link";
import { redirect } from "next/navigation";
import { requireOwner } from "@/lib/auth";
import { createAndLinkDriveFolder, linkDriveFolder } from "@/app/actions";
import { linkDriveFolderFromLink } from "@/app/pathway-actions";
import { getConnection, getItem, listChildren, listSharedFolders, type DriveItem } from "@/lib/google/drive";
import { SubmitButton } from "@/components/SubmitButton";

export const metadata = { title: "Choose a Drive folder" };

/** Fleur browses her Drive folders and picks (or makes) the one for this venture. */
export default async function ChooseDriveFolder({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ in?: string; problem?: string }> }) {
  const { id } = await params;
  const { in: inId, problem: linkProblem } = await searchParams;
  const { supabase } = await requireOwner();
  if (!(await getConnection())) redirect("/settings#drive");
  const { data: v } = await supabase.from("ventures").select("name,drive_folder_id").eq("id", id).single();

  const here = inId || "root";
  const shared = here === "shared";
  let current: DriveItem | null = null;
  let folders: DriveItem[] = [];
  let problem = false;
  try {
    [current, folders] = shared
      ? [null, await listSharedFolders()]
      : await Promise.all([here === "root" ? Promise.resolve(null) : getItem(here), listChildren(here, { foldersOnly: true })]);
  } catch {
    problem = true;
  }
  const parent = current?.parents?.[0];

  return (
    <section className="stack" style={{ maxWidth: 720 }}>
      <div className="stack" style={{ gap: 4 }}>
        <p className="eyebrow">Google Drive</p>
        <h2>Choose the folder for {v?.name ?? "this venture"}</h2>
        <p className="muted small">Its Project Manager will read, add and edit files in this folder and the folders inside it, and nowhere else in your Drive.</p>
      </div>

      <div className="card stack">
        <div className="row" style={{ alignItems: "center", justifyContent: "space-between" }}>
          <p style={{ margin: 0 }}>
            {here !== "root" ? <Link href={`/ventures/${id}/files/drive`}>My Drive</Link> : <strong>My Drive</strong>}
            {" · "}
            {shared ? <strong>Shared with me</strong> : <Link href={`/ventures/${id}/files/drive?in=shared`}>Shared with me</Link>}
            {current && (
              <>
                {" / "}
                <strong>{current.name}</strong>
              </>
            )}
          </p>
          {current && (
            <form action={linkDriveFolder.bind(null, id, current.id)}>
              <SubmitButton pending="Linking…">Use this folder</SubmitButton>
            </form>
          )}
        </div>
        {current && parent && (
          <p className="small" style={{ margin: 0 }}>
            <Link href={`/ventures/${id}/files/drive?in=${encodeURIComponent(parent)}`}>← Back up a level</Link>
          </p>
        )}
        <div className="rows">
          {problem && <p className="muted" style={{ paddingTop: 12 }}>Drive couldn&apos;t be opened. Try again, or reconnect it in Settings.</p>}
          {!problem && folders.length === 0 && <p className="muted" style={{ paddingTop: 12 }}>No folders in here.</p>}
          {folders.map((f) => (
            <div key={f.id}>
              <Link href={`/ventures/${id}/files/drive?in=${encodeURIComponent(f.id)}`}>{f.name}</Link>
              <form action={linkDriveFolder.bind(null, id, f.id)} className="meta">
                <SubmitButton pending="Linking…" className="btn quiet">
                  {f.id === v?.drive_folder_id ? "Linked" : "Use"}
                </SubmitButton>
              </form>
            </div>
          ))}
        </div>
      </div>

      <form action={linkDriveFolderFromLink.bind(null, id)} className="card stack">
        <h3>Or paste a folder link</h3>
        <p className="small muted" style={{ margin: 0 }}>
          Works for someone else&apos;s folder too: ask them to share it with your Google account as an Editor first.
        </p>
        {linkProblem && (
          <p className="small" style={{ color: "var(--alert)", margin: 0 }}>
            {linkProblem === "link" ? "That doesn't look like a Drive folder link." : linkProblem === "notfolder" ? "That link is to a file, not a folder." : "That folder isn't shared with your Google account yet."}
          </p>
        )}
        <div className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
          <input name="link" required aria-label="Folder link" placeholder="https://drive.google.com/drive/folders/…" />
          <SubmitButton pending="Linking…">Use it</SubmitButton>
        </div>
      </form>

      {!shared && (
      <form action={createAndLinkDriveFolder.bind(null, id, here)} className="card stack">
        <h3>Or make a new folder {current ? `inside ${current.name}` : "in My Drive"}</h3>
        <label>
          Folder name
          <input name="name" required defaultValue={current ? "" : v?.name ?? ""} />
        </label>
        <div>
          <SubmitButton pending="Creating…">Create and use it</SubmitButton>
        </div>
      </form>
      )}

      <p className="small">
        <Link href={`/ventures/${id}/files`}>Back to Files</Link>
      </p>
    </section>
  );
}
