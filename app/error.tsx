"use client";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="page" style={{ maxWidth: 640 }}>
      <p className="eyebrow">Something went wrong</p>
      <h1 style={{ fontSize: 40 }}>That page didn&apos;t load.</h1>
      <p className="lede">{error.message || "An unexpected error happened."}</p>
      {error.digest && <p className="small muted">Reference: {error.digest}</p>}
      <div className="row">
        <button className="btn" onClick={reset}>Try again</button>
        <a className="btn ghost" href="/login">Back to sign in</a>
      </div>
    </main>
  );
}
