import Link from "next/link";
export default function NotFound() {
  return (
    <main style={{ padding: 40 }} className="stack">
      <h1>Not found</h1>
      <p className="muted">This page doesn&apos;t exist, or you don&apos;t have access to it.</p>
      <Link href="/">Back to the portfolio</Link>
    </main>
  );
}
