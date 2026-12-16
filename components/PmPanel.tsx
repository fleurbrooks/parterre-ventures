"use client";
import { useEffect, useRef, useState } from "react";
import { markDraftsFailed } from "@/components/DraftKeeper";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AutoRefresh } from "./AutoRefresh";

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
            setState("sending");
            const r = await ask(fd);
            if (r.ok) {
              form.current?.reset();
              setState("sent");
            } else {
              markDraftsFailed();
              setState("failed");
            }
          }}
        >
          <input type="hidden" name="where" value={where === "Home" ? "" : where} />
          <textarea ref={box} name="body" rows={3} required placeholder="Ask anything, share an idea, or say what you'd like to do next…" aria-label="Message to your PM" />
          <div className="row" style={{ gap: 10, alignItems: "center" }}>
            <button className="btn" disabled={state === "sending"}>
              {state === "sending" ? "Sending…" : "Send"}
            </button>
            <span className="small muted" role="status">
              {state === "sent" ? "Sent. The reply appears below, usually within two minutes." : state === "failed" ? "That didn't send. Please try again." : ""}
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
