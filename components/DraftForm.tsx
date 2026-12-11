"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";

type Values = Record<string, string>;
type Saved = { values: Values; at: number };

function read(form: HTMLFormElement, keys: string[]): Values {
  const fd = new FormData(form);
  const out: Values = {};
  for (const k of keys) out[k] = String(fd.get(k) ?? "");
  return out;
}

function fill(form: HTMLFormElement, values: Values) {
  for (const [k, val] of Object.entries(values)) {
    if (!val) continue;
    const els = form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(`[name="${CSS.escape(k)}"]`);
    els.forEach((el) => {
      if (el instanceof HTMLInputElement && el.type === "radio") el.checked = el.value === val;
      else el.value = val;
    });
  }
}

/**
 * A form that keeps what's typed: saved on this device as you go, and to the venture every few seconds,
 * so a refresh, a dropped connection or an app update never loses answers.
 */
export function DraftForm({
  action,
  storageKey,
  keys,
  saveDraft,
  children,
  className,
  style,
}: {
  action: (formData: FormData) => void | Promise<void>;
  storageKey: string;
  keys: string[];
  saveDraft: (values: Values) => Promise<unknown>;
  children: ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [note, setNote] = useState<string>("");

  useEffect(() => {
    const form = ref.current;
    if (!form) return;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const saved = JSON.parse(raw) as Saved;
        if (saved?.values && Object.values(saved.values).some((x) => x.trim())) {
          fill(form, saved.values);
          setNote("Your unsent answers are back where you left them.");
        }
      }
    } catch {}
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [storageKey]);

  function onChange() {
    const form = ref.current;
    if (!form) return;
    const values = read(form, keys);
    try {
      localStorage.setItem(storageKey, JSON.stringify({ values, at: Date.now() } satisfies Saved));
    } catch {}
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      saveDraft(values)
        .then(() => setNote("Draft saved"))
        .catch(() => setNote("Draft kept on this device"));
    }, 1500);
  }

  return (
    <form ref={ref} action={action} data-nodraft onInput={onChange} onChange={onChange} className={className} style={style}>
      {children}
      <p className="small muted" aria-live="polite" style={{ minHeight: "1.2em", margin: 0 }}>
        {note}
      </p>
    </form>
  );
}

/** Forget a device draft once it has been sent. */
export function ClearDraft({ storageKey }: { storageKey: string }) {
  useEffect(() => {
    try {
      localStorage.removeItem(storageKey);
    } catch {}
  }, [storageKey]);
  return null;
}
