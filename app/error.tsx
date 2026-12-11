"use client";
import { useEffect } from "react";
import { markDraftsFailed } from "@/components/DraftKeeper";

/** After a new release, an open page can point at code that no longer exists. Reload once to pick up the new version. */
function isStaleRelease(error: Error) {
  return /Server Action .* was not found|Failed to find Server Action|ChunkLoadError|Loading chunk .* failed/i.test(error.message ?? "");
}

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const stale = isStaleRelease(error);
  useEffect(() => {
    // Whatever was just being sent didn't arrive: keep it so it comes back after the reload.
    markDraftsFailed();
    if (!stale) return;
    const key = "parterre-reloaded-at";
    const last = Number(sessionStorage.getItem(key) ?? 0);
    if (Date.now() - last > 30_000) {
      sessionStorage.setItem(key, String(Date.now()));
      window.location.reload();
    }
  }, [stale]);

  return (
    <main className="page" style={{ maxWidth: 640 }}>
      <p className="eyebrow">{stale ? "Updating" : "Something went wrong"}</p>
      <h1 style={{ fontSize: 40 }}>{stale ? "The app was just updated." : "That page didn't load."}</h1>
      <p className="lede">
        {stale ? "Reloading to the new version. If nothing happens, refresh the page and try again." : "Please try again. If it keeps happening, send a screenshot."}
      </p>
      {error.digest && <p className="small muted">Reference: {error.digest}</p>}
      <div className="row">
        <button className="btn" onClick={() => (stale ? window.location.reload() : reset())}>
          {stale ? "Reload" : "Try again"}
        </button>
        <a className="btn ghost" href="/">Back to the Studio</a>
      </div>
    </main>
  );
}
