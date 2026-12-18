import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// The team carries on with its own pathway steps in a fresh server run, so each round gets its full time.
// The request is signed with a server-only secret, so only the app itself can start a round.

const secret = () => `carry-on:${process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""}`;
const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest("hex");

export function verifyCarryOn(ventureId: string, round: number, at: number, sig: string) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || Math.abs(Date.now() - at) > 5 * 60_000) return false;
  const want = Buffer.from(sign(`${ventureId}:${round}:${at}`));
  const got = Buffer.from(String(sig));
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Start the next round of team work. Returns once the round is queued, not when it finishes. */
export async function scheduleCarryOn(ventureId: string, round: number) {
  const site = process.env.NEXT_PUBLIC_SITE_URL || "https://parterreventures.com";
  const at = Date.now();
  await fetch(`${site}/api/pm/carry-on`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ventureId, round, at, sig: sign(`${ventureId}:${round}:${at}`) }),
    signal: AbortSignal.timeout(15_000),
  }).catch((e) => console.error("Couldn't start the team's next round", ventureId, (e as Error).message));
}
