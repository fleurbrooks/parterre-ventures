"use client";

/** Opens the "Ask your PM" panel with a question already written, ready to send or change. */
export function AskPmButton({ prompt, children, className = "btn ghost" }: { prompt: string; children: React.ReactNode; className?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new CustomEvent("pm:ask", { detail: prompt }))}>
      {children}
    </button>
  );
}
