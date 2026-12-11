"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * Keeps what people type, everywhere in the app. Every text box is saved on this device as you type
 * and comes back after a refresh, a dropped connection or an app update. Once something is sent it is
 * kept for a few minutes only in case the send fails; a successful send clears it.
 * Opt a form or field out with data-nodraft; give a form that appears on many pages one name with data-draft.
 */

const PREFIX = "parterre-keep:";
const SENT_KEEP_MS = 3 * 60_000;
const MAX_AGE_MS = 14 * 24 * 60 * 60_000;

type Entry = { v: string; at: number; sentAt?: number; failed?: boolean };
type Field = HTMLTextAreaElement | HTMLInputElement;

const TEXT_TYPES = new Set(["text", "search", "url", "email", "tel", "number", ""]);

function isDraftable(el: Element | null): el is Field {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return !!el.name && !el.closest("[data-nodraft]") && !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement)
    return TEXT_TYPES.has(el.type) && !!el.name && !el.name.startsWith("$") && !el.closest("[data-nodraft]") && !el.readOnly && !el.disabled;
  return false;
}

/** Same page, same form, same field. Hidden inputs (like which message a reply is for) tell forms apart. */
function keyFor(el: Field) {
  const form = el.form;
  // A form can name itself (data-draft) when it appears on many pages, like the Ask your PM panel.
  const named = form?.dataset.draft;
  if (named) return `${PREFIX}${named}|${el.name}`;
  const ctx = form
    ? Array.from(form.querySelectorAll<HTMLInputElement>('input[type="hidden"]'))
        .filter((h) => h.name && !h.name.startsWith("$"))
        .map((h) => `${h.name}=${h.value}`)
        .join("&")
    : "";
  return `${PREFIX}${location.pathname}|${ctx}|${el.name}`;
}

function read(key: string): Entry | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Entry) : null;
  } catch {
    return null;
  }
}
function write(key: string, e: Entry | null) {
  try {
    if (e) localStorage.setItem(key, JSON.stringify(e));
    else localStorage.removeItem(key);
  } catch {}
}

function setValue(el: Field, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  el.dataset.draftRestoring = "1";
  el.dispatchEvent(new Event("input", { bubbles: true }));
  delete el.dataset.draftRestoring;
}

/** Called when a send fails (for example during an app update), so what was sent comes back. */
export function markDraftsFailed() {
  try {
    const now = Date.now();
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(PREFIX)) continue;
      const e = read(k);
      if (e?.sentAt && now - e.sentAt < 60_000) write(k, { ...e, failed: true });
    }
  } catch {}
}

function tidy() {
  try {
    const now = Date.now();
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX)) keys.push(k);
    }
    for (const k of keys) {
      const e = read(k);
      if (!e || now - e.at > MAX_AGE_MS || (e.sentAt && !e.failed && now - e.sentAt > SENT_KEEP_MS)) write(k, null);
    }
  } catch {}
}

function restore(el: Field) {
  if (el.dataset.draftSeen) return;
  el.dataset.draftSeen = "1";
  const key = keyFor(el);
  const e = read(key);
  if (!e) return;
  if (e.sentAt && !e.failed) return; // sent; waiting to hear it worked
  if (el.value !== el.defaultValue || e.v === el.value) return; // never overwrite something already typed
  setValue(el, e.v);
  write(key, { v: e.v, at: e.at });
}

function scan(root: ParentNode) {
  root.querySelectorAll("textarea, input").forEach((el) => {
    if (isDraftable(el)) restore(el);
  });
}

export function DraftKeeper() {
  const pathname = usePathname();

  useEffect(() => {
    tidy();
    const onInput = (ev: Event) => {
      const el = ev.target as Element;
      if (!isDraftable(el) || el.dataset.draftRestoring) return;
      const key = keyFor(el);
      if (el.value === el.defaultValue || !el.value.trim()) write(key, null);
      else write(key, { v: el.value.slice(0, 20_000), at: Date.now() });
    };
    const onSubmit = (ev: Event) => {
      const form = ev.target as HTMLFormElement;
      if (!(form instanceof HTMLFormElement) || form.closest("[data-nodraft]")) return;
      const now = Date.now();
      for (const el of Array.from(form.elements)) {
        if (!isDraftable(el)) continue;
        const key = keyFor(el);
        const e = read(key);
        if (e) write(key, { ...e, sentAt: now });
      }
    };
    const onReset = (ev: Event) => {
      const form = ev.target as HTMLFormElement;
      if (!(form instanceof HTMLFormElement)) return;
      for (const el of Array.from(form.elements)) if (isDraftable(el)) write(keyFor(el), null);
    };
    const onFailure = (ev: PromiseRejectionEvent | ErrorEvent) => {
      const msg = String((ev as PromiseRejectionEvent).reason?.message ?? (ev as ErrorEvent).message ?? "");
      if (/Server Action|Failed to fetch|NetworkError|Load failed/i.test(msg)) markDraftsFailed();
    };
    document.addEventListener("input", onInput, true);
    document.addEventListener("change", onInput, true);
    document.addEventListener("submit", onSubmit, true);
    document.addEventListener("reset", onReset, true);
    window.addEventListener("unhandledrejection", onFailure);
    window.addEventListener("error", onFailure);
    const mo = new MutationObserver((muts) => {
      for (const m of muts) m.addedNodes.forEach((n) => n instanceof Element && (isDraftable(n) ? restore(n) : scan(n)));
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("change", onInput, true);
      document.removeEventListener("submit", onSubmit, true);
      document.removeEventListener("reset", onReset, true);
      window.removeEventListener("unhandledrejection", onFailure);
      window.removeEventListener("error", onFailure);
      mo.disconnect();
    };
  }, []);

  // A new page can reuse the same text boxes, so look again after each navigation.
  useEffect(() => {
    document.querySelectorAll<HTMLElement>("[data-draft-seen]").forEach((el) => delete el.dataset.draftSeen);
    const t = setTimeout(() => scan(document), 0);
    return () => clearTimeout(t);
  }, [pathname]);

  return null;
}
