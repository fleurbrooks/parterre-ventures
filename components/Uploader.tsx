"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { recordUploads, type UploadedFile } from "@/app/actions";

const MAX = 50 * 1024 * 1024;

/** Upload documents and images straight to the venture's private storage. */
export function Uploader({ ventureId, compact = false }: { ventureId: string; compact?: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState("");
  const [tell, setTell] = useState(true);
  const [state, setState] = useState<"idle" | "uploading" | "done" | "error">("idle");
  const [message, setMessage] = useState("");

  async function upload() {
    if (!files.length) return;
    const tooBig = files.find((f) => f.size > MAX);
    if (tooBig) {
      setState("error");
      setMessage(`${tooBig.name} is over 50 MB.`);
      return;
    }
    setState("uploading");
    const supabase = createClient();
    const done: UploadedFile[] = [];
    for (const f of files) {
      const safe = f.name.replace(/[^\w.\-]+/g, "-").slice(-80);
      const path = `${ventureId}/${crypto.randomUUID()}-${safe}`;
      const { error } = await supabase.storage.from("venture-files").upload(path, f, { contentType: f.type || undefined });
      if (error) {
        setState("error");
        setMessage(`${f.name} didn't upload: ${error.message}`);
        return;
      }
      done.push({ path, name: f.name, mime: f.type, size: f.size });
    }
    await recordUploads(ventureId, done, note, tell);
    setFiles([]);
    setNote("");
    if (input.current) input.current.value = "";
    setState("done");
    setMessage(tell ? "Uploaded. Your Project Manager is reading it now." : "Uploaded.");
    router.refresh();
  }

  return (
    <div className={compact ? "uploader compact" : "uploader card"}>
      <label className="drop">
        <input
          ref={input}
          type="file"
          multiple
          accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.md,.ppt,.pptx"
          onChange={(e) => {
            setFiles(Array.from(e.target.files ?? []));
            setState("idle");
          }}
        />
        <span>
          {files.length ? files.map((f) => f.name).join(", ") : compact ? "Attach documents or images" : "Choose documents or images to add"}
        </span>
      </label>
      {files.length > 0 && (
        <>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What is it, or why does it matter? (optional)" aria-label="Note" />
          <label className="check small">
            <input type="checkbox" checked={tell} onChange={(e) => setTell(e.target.checked)} /> Ask the Project Manager to look at it now
          </label>
          <div>
            <button type="button" className="btn" onClick={upload} disabled={state === "uploading"}>
              {state === "uploading" ? "Uploading…" : files.length === 1 ? "Upload file" : `Upload ${files.length} files`}
            </button>
          </div>
        </>
      )}
      {message && (
        <p role="status" className="small" style={{ color: state === "error" ? "var(--alert)" : "var(--muted)" }}>
          {message}
        </p>
      )}
    </div>
  );
}
