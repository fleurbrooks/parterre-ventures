"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export interface SiteLink {
  id: string;
  name: string;
  accent: string;
  hint: string;
  /** Hidden by the owner: left out of the menu unless you're on that venture's site. */
  hidden?: boolean;
}

/** The pill that moves between the Studio and the venture sites you belong to. */
export function SiteSwitcher({ sites, studioLabel }: { sites: SiteLink[]; studioLabel: string | null }) {
  const path = usePathname();
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [path]);
  const currentId = path.match(/^\/ventures\/([^/]+)/)?.[1];
  const current = sites.find((s) => s.id === currentId);
  const listed = sites.filter((s) => !s.hidden || s.id === currentId);
  const label = current?.name ?? studioLabel ?? "Your projects";
  const accent = current?.accent ?? "#2F6B67";

  return (
    <details className="menu" ref={ref}>
      <summary className="pill-btn" aria-label={`Current site: ${label}. Switch site`}>
        <span className="swatch" style={{ background: accent }} />
        {label}
        <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      </summary>
      <nav className="sheet" aria-label="Your sites">
        {studioLabel && (
          <>
            <Link href="/" aria-current={!current ? "page" : undefined}>
              <span className="swatch" style={{ background: "#2F6B67" }} />
              <span className="site-name">{studioLabel}</span>
              {!current && <span className="hint">Here</span>}
            </Link>
            {listed.length > 0 && <hr />}
          </>
        )}
        {listed.map((s) => (
          <Link key={s.id} href={`/ventures/${s.id}`} aria-current={s.id === currentId ? "page" : undefined}>
            <span className="swatch" style={{ background: s.accent }} />
            <span className="site-name">{s.name}</span>
            <span className="hint">{s.id === currentId ? "Here" : s.hint}</span>
          </Link>
        ))}
      </nav>
    </details>
  );
}
