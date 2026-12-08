import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MODULES, type Level, type Module, type Profile } from "./auth";

const RANK: Record<Level, number> = { none: 0, view: 1, propose: 2, edit: 3 };

export async function ventureAccess(supabase: SupabaseClient, profile: Profile, ventureId: string) {
  let perms: Record<Module, Level>;
  if (profile.is_owner) {
    perms = Object.fromEntries(MODULES.map((m) => [m, "edit"])) as Record<Module, Level>;
  } else {
    const { data } = await supabase
      .from("venture_members")
      .select("permissions")
      .eq("venture_id", ventureId)
      .eq("user_id", profile.id)
      .maybeSingle();
    const p = (data?.permissions ?? {}) as Partial<Record<Module, Level>>;
    perms = Object.fromEntries(MODULES.map((m) => [m, p[m] ?? "none"])) as Record<Module, Level>;
  }
  return {
    can: (m: Module, level: Level) => RANK[perms[m]] >= RANK[level],
    isOwner: profile.is_owner,
  };
}
