"use client";
import { useEffect, useRef, useState } from "react";
import { markDraftsFailed } from "@/components/DraftKeeper";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AutoRefresh } from "./AutoRefresh";
import { uploadToVenture } from "@/lib/upload";

const MAX_FILES = 10;
const MAX_BYTES = 50 * 1024 * 1024;

/**
 * "Ask your PM" from any venture page: a round button in the corner opens a panel from the
 * right, over the page you are on. The PM is told which page you were looking at.
 */
export function PmPanel({
  ventureId,
  busy,
  partTitles,
  ask,
  children,
}: {
  ventureId: string;
  busy: boolean;
  partTitles: Record<string, string>;
  ask: (fd: FormData) => Promise<{ ok: boolean }>;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [files, setFiles] = useState<File[]>([]);
  const [problem, setProblem] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  // Small previews of attached photos, released when they're removed.
  const [previews, setPreviews] = useState<Map<File, string>>(new Map());
  useEffect(() => {
    const m = new Map<File, string>();
    for (const f of files) if (f.type.startsWith("image/")) m.set(f, URL.createObjectURL(f));
    setPreviews(m);
    return () => m.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);
  const path = usePathname();
  const form = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const base = `/ventures/${ventureId}`;

  useEffect(() => {
    if (!open) return;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Buttons elsewhere on the page (AskPmButton) open the panel with a question ready to send.
  useEffect(() => {
    const onAsk = (e: Event) => {
      const text = (e as CustomEvent<string>).detail ?? "";
      setOpen(true);
      setState("idle");
      requestAnimationFrame(() => {
        if (box.current) {
          box.current.value = text;
          box.current.focus();
          box.current.setSelectionRange(text.length, text.length);
        }
      });
    };
    window.addEventListener("pm:ask", onAsk);
    return () => window.removeEventListener("pm:ask", onAsk);
  }, []);

  // The full conversation has its own page; no corner button there.
  if (path.startsWith(`${base}/conversation`)) return null;

  const rest = path.slice(base.length);
  const where = rest.startsWith("/pathway/")
    ? `the "${partTitles[rest.split("/")[2]] ?? "pathway"}" part of the pathway`
    : rest.startsWith("/work/")
      ? "a step's page"
      : rest.startsWith("/files")
        ? "Files"
        : rest.startsWith("/team")
          ? "the Team page"
          : rest.startsWith("/checklists")
            ? "Checklists"
            : rest.startsWith("/plan")
              ? "the pathway plan"
              : rest.startsWith("/deliverables")
                ? "a saved document"
                : rest.startsWith("/money")
                  ? "Money"
                  : rest.startsWith("/marketing")
                    ? "Marketing"
                    : rest.startsWith("/design")
                    ? "Design"
                    : rest.startsWith("/settings")
                  ? "Settings"
                  : "Home";

  return (
    <>
      <button type="button" className="pm-fab no-print" onClick={() => setOpen(true)} aria-expanded={open} aria-controls="pm-panel">
        <span className="badge pm" aria-hidden="true">PM</span>
        Ask your PM
        {busy && <span className="dot live" aria-label="Your PM is working" />}
      </button>
      {open && <div className="pm-scrim no-print" onClick={() => setOpen(false)} aria-hidden="true" />}
      <aside id="pm-panel" className={`pm-panel no-print${open ? " open" : ""}`} aria-label="Ask your Project Manager" aria-hidden={!open}>
        <AutoRefresh active={open && (busy || state === "sent")} ms={3000} />
        <header className="pm-panel-head">
          <span>
            <strong>Your Project Manager</strong>
            <span className="small muted" style={{ display: "block" }}>
              {busy ? "Working on it now…" : `You're on ${where}`}
            </span>
          </span>
          <button type="button" className="btn quiet" onClick={() => setOpen(false)} aria-label="Close">
            Close
          </button>
        </header>
        <form
          ref={form}
          className="pm-panel-form"
          data-draft={`pm-panel-${ventureId}`}
          action={async (fd) => {
            setProblem("");
            const body = String(fd.get("body") ?? "").trim();
            if (!body && !files.length) {
              setProblem("Write a message or attach something first.");
              return;
            }
            setState("sending");
            if (files.length) {
              try {
                const done = await uploadToVenture(ventureId, files);
                fd.set("files", JSON.stringify(done));
              } catch (e) {
                markDraftsFailed();
                setState("failed");
                setProblem((e as Error).message || "The attachments didn't upload.");
                return;
              }
            }
            const r = await ask(fd);
            if (r.ok) {
              form.current?.reset();
              setFiles([]);
              if (picker.current) picker.current.value = "";
              setState("sent");
            } else {
              markDraftsFailed();
              setState("failed");
            }
          }}
        >
          <input type="hidden" name="where" value={where === "Home" ? "" : where} />
          <textarea ref={box} name="body" rows={3} placeholder="Ask anything, share an idea, or say what you'd like to do next…" aria-label="Message to your PM" />
          <div className="pm-attach">
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              data-nodraft
              accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.md,.ppt,.pptx"
              onChange={(e) => {
                const picked = Array.from(e.target.files ?? []);
                const big = picked.find((f) => f.size > MAX_BYTES);
                setProblem(big ? `${big.name} is over 50 MB, so it was left out.` : "");
                setFiles((cur) => [...cur, ...picked.filter((f) => f.size <= MAX_BYTES)].slice(0, MAX_FILES));
                e.target.value = "";
              }}
            />
            <button type="button" className="btn ghost pm-attach-btn" onClick={() => picker.current?.click()} disabled={state === "sending" || files.length >= MAX_FILES}>
              <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
                <path d="M13.5 6.5l-6 6a1.8 1.8 0 0 0 2.5 2.5l6.2-6.2a3.3 3.3 0 0 0-4.7-4.7L5.3 10.3a4.8 4.8 0 0 0 6.8 6.8l4.4-4.4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              Add photos or files
            </button>
            {files.length > 0 && (
              <ul className="pm-attach-list" aria-label="Attached">
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`}>
                    {previews.get(f) ? <img src={previews.get(f)} alt="" /> : <span aria-hidden="true">📎</span>}
                    <span className="nm">{f.name}</span>
                    <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))}>
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="row" style={{ gap: 10, alignItems: "center" }}>
            <button className="btn" disabled={state === "sending"}>
              {state === "sending" ? (files.length ? "Uploading and sending…" : "Sending…") : "Send"}
            </button>
            <span className="small muted" role="status">
              {problem || (state === "sent" ? "Sent. The reply appears below, usually within two minutes." : state === "failed" ? "That didn't send. Please try again." : "")}
            </span>
          </div>
        </form>
        <div className="pm-panel-feed">{children}</div>
        <Link href={`${base}/conversation`} className="small pm-panel-all" onClick={() => setOpen(false)}>
          See the whole conversation
        </Link>
      </aside>
    </>
  );
}
