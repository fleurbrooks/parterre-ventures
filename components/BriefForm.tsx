"use client";
import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { createVentures, launchVenture, prepareVenture, restartVenture, updateBrief, type UploadedFile } from "@/app/actions";

const MAX = 50 * 1024 * 1024;
const ACCEPT = "image/*,application/pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.md,.ppt,.pptx";

/**
 * A brief for a new idea, or for restarting a venture: typed words, attached files
 * (a PDF brief, documents, images), or both.
 */
export function BriefForm({ mode, ventureId, ventureName }: { mode: "new" | "restart" | "update"; ventureId?: string; ventureName?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");

  async function uploadAll(id: string): Promise<UploadedFile[]> {
    const supabase = createClient();
    const done: UploadedFile[] = [];
    for (const [i, f] of files.entries()) {
      setBusy(`Uploading ${files.length > 1 ? `${i + 1} of ${files.length}` : f.name}…`);
      const safe = f.name.replace(/[^\w.\-]+/g, "-").slice(-80);
      const path = `${id}/${crypto.randomUUID()}-${safe}`;
      const { error } = await supabase.storage.from("venture-files").upload(path, f, { contentType: f.type || undefined });
      if (error) throw new Error(`${f.name} didn't upload. Please try again.`);
      done.push({ path, name: f.name, mime: f.type, size: f.size });
    }
    return done;
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const brief = String(fd.get(mode === "new" ? "ideas" : "brief") ?? "").trim();
    setProblem("");
    if (!brief && !files.length) {
      setProblem("Write a few words or attach your brief.");
      return;
    }
    const tooBig = files.find((f) => f.size > MAX);
    if (tooBig) {
      setProblem(`${tooBig.name} is over 50 MB.`);
      return;
    }
    try {
      if (mode === "new") {
        if (!files.length) {
          setBusy("Starting the Project Manager…");
          await createVentures(fd);
          return;
        }
        setBusy("Setting up the venture…");
        const id = await prepareVenture(brief);
        const uploaded = await uploadAll(id);
        setBusy("Starting the Project Manager…");
        await launchVenture(id, uploaded);
      } else if (ventureId) {
        const uploaded = files.length ? await uploadAll(ventureId) : [];
        setBusy(mode === "update" ? "Sending to your Project Manager…" : "Restarting…");
        if (mode === "update") await updateBrief(ventureId, fd, uploaded);
        else await restartVenture(ventureId, fd, uploaded);
      }
    } catch (err) {
      // A redirect after success also lands here in some versions; let it through.
      if ((err as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw err;
      setBusy("");
      setProblem((err as Error).message || "That didn't go through. Please try again.");
    }
  }

  return (
    <form onSubmit={onSubmit} className="stack brief-form">
      <label>
        {mode === "new" ? "Your idea" : mode === "update" ? "What's new or changed" : "New brief"}
        <textarea
          name={mode === "new" ? "ideas" : "brief"}
          rows={mode === "new" ? 6 : 7}
          placeholder={
            mode === "new"
              ? "One sentence is enough, or attach your brief below"
              : mode === "update"
                ? "New direction, details or decisions, or attach an updated brief below"
                : "Describe the venture as you see it now, or attach your brief below"
          }
        />
      </label>

      <div className="stack" style={{ gap: 8 }}>
        <span className="field-label">Attach a brief, documents or images <span className="muted">(optional)</span></span>
        <label className="drop">
          <input
            ref={input}
            type="file"
            multiple
            accept={ACCEPT}
            onChange={(e) => {
              setFiles(Array.from(e.target.files ?? []));
              setProblem("");
            }}
          />
          <span>{files.length ? files.map((f) => f.name).join(", ") : "Choose files: PDF, Word, images, spreadsheets"}</span>
        </label>
        {files.length > 0 && (
          <p className="small muted">
            The Project Manager reads {files.length === 1 ? "it" : "them"} closely as part of your brief, and {files.length === 1 ? "it's" : "they're"} kept in the venture&apos;s Files. PDFs, images and text files are read in full; for Word or PowerPoint, a PDF copy reads best.
          </p>
        )}
      </div>

      {mode === "new" && files.length === 0 && (
        <label className="check">
          <input type="checkbox" name="several" />
          These are several ideas, one per line
        </label>
      )}
      {mode === "restart" && (
        <>
          <label>
            Name <span className="muted">(leave as is to keep it)</span>
            <input name="name" defaultValue={ventureName} />
          </label>
          <label className="check">
            <input type="checkbox" name="keep_docs" /> Keep the earlier documents too
          </label>
        </>
      )}

      {problem && (
        <p role="alert" className="small" style={{ color: "var(--alert)" }}>
          {problem}
        </p>
      )}
      <div>
        <button className="btn" disabled={!!busy}>
          {busy || (mode === "new" ? "Start work" : mode === "update" ? "Update the brief" : "Restart from this brief")}
        </button>
      </div>
    </form>
  );
}
