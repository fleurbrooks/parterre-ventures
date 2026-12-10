import Link from "next/link";
import { Logo } from "@/components/Logo";

/** A plain, public page for the privacy policy and terms. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "48px 20px 80px" }} className="stack">
      <Link href="/" className="row" style={{ textDecoration: "none", color: "inherit", alignItems: "center" }}>
        <Logo size={36} />
        <span>
          <strong>Parterre</strong> <span className="eyebrow">Ventures</span>
        </span>
      </Link>
      <div className="stack" style={{ gap: 4, marginTop: 24 }}>
        <h1>{title}</h1>
        <p className="small muted">Last updated {updated}</p>
      </div>
      <div className="stack legal">{children}</div>
      <p className="small muted" style={{ marginTop: 32 }}>
        <Link href="/privacy">Privacy</Link> · <Link href="/terms">Terms</Link> · Questions: <a href="mailto:hello@parterreventures.com">hello@parterreventures.com</a>
      </p>
    </main>
  );
}
