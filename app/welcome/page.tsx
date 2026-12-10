import Link from "next/link";
import { Logo } from "@/components/Logo";

export const metadata = {
  title: { absolute: "Parterre Ventures: a private venture studio" },
  description: "Parterre Ventures is a private venture studio where an AI Project Manager helps a founder take each business idea from first pitch to launch.",
  robots: { index: true, follow: true },
};

/** Public home page for signed-out visitors (shown at parterreventures.com). */
export default function Welcome() {
  return (
    <main className="welcome">
      <header className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <span className="wordmark">
          <Logo size={34} />
          <span>
            <strong style={{ fontFamily: "var(--serif)", fontSize: 22, fontWeight: 500 }}>Parterre</strong> <span className="eyebrow">Ventures</span>
          </span>
        </span>
        <Link href="/login" className="btn ghost">
          Sign in
        </Link>
      </header>

      <section className="welcome-hero stack">
        <p className="eyebrow">A private venture studio</p>
        <h1>Ideas, tended into businesses.</h1>
        <p className="lead">
          Parterre Ventures is where Fleur and the people she invites build new businesses. Each idea becomes a venture with its own AI Project Manager, which
          writes the pitch, plans the next steps, does the research and keeps the work moving, while the founder makes the decisions.
        </p>
        <div>
          <Link href="/login" className="btn">
            Sign in to the Studio
          </Link>
        </div>
        <p className="small muted">Access is by invitation only.</p>
      </section>

      <section className="welcome-grid">
        <div className="card stack">
          <h2>A guided journey</h2>
          <p>Every venture moves from idea to pitch, validation, brand and launch, always showing what&apos;s done, what&apos;s next and one clear step to take.</p>
        </div>
        <div className="card stack">
          <h2>Founder in control</h2>
          <p>Nothing is spent, published or sent without the founder&apos;s approval. Collaborators see only the ventures they&apos;re invited to.</p>
        </div>
        <div className="card stack">
          <h2>Google Drive, folder by folder</h2>
          <p>
            The Studio owner can connect Google Drive and choose one folder for each venture. That venture&apos;s Project Manager reads, creates and edits documents in
            that folder only, so plans and research live alongside the founder&apos;s own files. It never shares or deletes anything, and access can be removed at any time.
          </p>
        </div>
      </section>

      <footer className="small muted row" style={{ gap: 16 }}>
        <span>© 2026 Parterre Ventures · Brisbane, Australia</span>
        <Link href="/privacy">Privacy policy</Link>
        <Link href="/terms">Terms of use</Link>
        <a href="mailto:hello@parterreventures.com">hello@parterreventures.com</a>
      </footer>
    </main>
  );
}
