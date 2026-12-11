"use client";
import { useEffect, useRef } from "react";

/** The pathway stays open beside the page on wide screens and folds to one line on phones. */
export function PathwayShell({ summary, children }: { summary: React.ReactNode; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (ref.current && window.matchMedia("(max-width: 900px)").matches) ref.current.open = false;
  }, []);
  return (
    <details ref={ref} className="pw-wrap" open>
      <summary className="pw-head">{summary}</summary>
      {children}
    </details>
  );
}
