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
  return multiline ? <textarea ref={ref} onInput={onInput} {...props} /> : <input ref={ref} onInput={onInput} {...props} />;
}

/** Forget saved drafts once the page confirms they arrived, and bring the confirmation into view. */
export function SentConfirmed({ draftKeys }: { draftKeys: string[] }) {
  useEffect(() => {
    for (const k of draftKeys) localStorage.removeItem(store(k));
    document.getElementById("sent")?.scrollIntoView({ block: "center" });
  }, [draftKeys]);
  return null;
}
