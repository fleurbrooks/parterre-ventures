import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/**
 * Ventures the Studio owner has chosen to keep off their Studio screens (home, site menu, Inbox),
 * for example before showing someone their screen. Only the owner's own view changes: the
 * venture's work, its team and its collaborators carry on as usual.
 * Reads every column so the app keeps working before the database update adds this one.
 */
export const hiddenVentureIds = cache(async (isOwner: boolean): Promise<Set<string>> => {
  if (!isOwner) return new Set();
  const supabase = await createClient();
  const { data } = await supabase.from("studio_settings").select("*").eq("id", 1).maybeSingle();
  const ids = (data as { hidden_venture_ids?: string[] | null } | null)?.hidden_venture_ids;
  return new Set(Array.isArray(ids) ? ids : []);
});
