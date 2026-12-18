import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { runProjectManager } from "./pm";

const WEEK_MS = 7 * 24 * 60 * 60_000;

/**
 * A light, at most weekly check that a venture's site still matches where things are up to.
 * Claims the check first, so two visits at once never start two runs. `force` runs it now.
 */
export async function alignVenture(ventureId: string, force = false) {
  const admin = createAdminClient();
  const now = new Date();
  let q = admin.from("ventures").update({ aligned_at: now.toISOString() }).eq("id", ventureId).eq("pm_busy", false).in("status", ["idea", "pitching", "active"]);
  if (!force) q = q.or(`aligned_at.is.null,aligned_at.lt.${new Date(now.getTime() - WEEK_MS).toISOString()}`);
  const { data, error } = await q.select("id");
  if (error || !data?.length) return; // Not due, busy, or the update isn't run yet.
  await runProjectManager(ventureId, { align: true });
}
