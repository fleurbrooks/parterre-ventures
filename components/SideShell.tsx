"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Logo } from "./Logo";

export function SideShell({ side, children }: { side: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  return (
    <div className="shell">
      <div className="mobile-top">
        <span className="row" style={{ gap: 8 }}>
          <Logo size={26} />
          <span style={{ fontFamily: "var(--serif)", fontWeight: 600, fontSize: 21 }}>Parterre</span>
        </span>
        <button onClick={() => setOpen(true)} aria-expanded={open} aria-controls="side">Menu</button>
      </div>
      <aside id="side" className={`side${open ? " open" : ""}`}>
        {open && (
          <button className="btn ghost no-print" style={{ color: "var(--ivory)", alignSelf: "flex-end" }} onClick={() => setOpen(false)}>
            Close
          </button>
        )}
        {side}
      </aside>
      <main className="content">{children}</main>
    </div>
  );
}
