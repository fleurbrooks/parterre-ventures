"use client";
import { useEffect, useRef } from "react";

const store = (k: string) => `parterre-draft:${k}`;

/**
 * A text box that keeps what you type on this device until it is sent, so a long brief
 * survives a reload, an app update or a failed send.
 */
export function DraftText({ draftKey, multiline = true, ...props }: { draftKey: string; multiline?: boolean } & React.TextareaHTMLAttributes<HTMLTextAreaElement> & React.InputHTMLAttributes<HTMLInputElement>) {
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  useEffect(() => {
    const saved = localStorage.getItem(store(draftKey));
    if (saved && ref.current && !ref.current.value) ref.current.value = saved;
  }, [draftKey]);
  const onInput = (e: React.FormEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    const v = e.currentTarget.value;
    if (v.trim()) localStorage.setItem(store(draftKey), v);
    else localStorage.removeItem(store(draftKey));
  };
  // data-nodraft: this box keeps its own draft, so the app-wide keeper leaves it alone.
  return multiline ? <textarea ref={ref} onInput={onInput} data-nodraft="" {...props} /> : <input ref={ref} onInput={onInput} data-nodraft="" {...props} />;
}

/** Forget saved drafts once the page confirms they arrived, and bring the confirmation into view. */
export function SentConfirmed({ draftKeys }: { draftKeys: string[] }) {
  const done = useRef(false);
  const keys = draftKeys.join("|");
  useEffect(() => {
    // Only once per visit: the page refreshes itself while a reply is on its way,
    // and that must never move where the person has scrolled to.
    if (done.current) return;
    done.current = true;
    for (const k of keys.split("|")) localStorage.removeItem(store(k));
    document.getElementById("sent")?.scrollIntoView({ block: "center" });
  }, [keys]);
  return null;
}
