import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  is_owner: boolean;
}

export async function requireProfile() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  let { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  if (!profile) {
    // The account was made before the database setup ran (or the setup trigger missed it):
    // create the profile now rather than sending the person back to sign in.
    const admin = createAdminClient();
    const { data: settings, error: settingsError } = await admin.from("studio_settings").select("owner_email").eq("id", 1).maybeSingle();
    if (settingsError || !settings) {
      console.error("Profile setup: studio_settings unreadable", settingsError?.message);
      redirect("/login?problem=setup");
    }
    const email = user.email ?? "";
    const { data: created, error } = await admin
      .from("profiles")
      .upsert({ id: user.id, email, is_owner: email.toLowerCase() === String(settings.owner_email).toLowerCase() })
      .select("*")
      .single();
    if (error || !created) {
      console.error("Profile setup failed", error?.message);
      redirect("/login?problem=profile");
    }
    profile = created;
  }
  return { supabase, profile: profile as Profile };
}

export async function requireOwner() {
  const ctx = await requireProfile();
  if (!ctx.profile.is_owner) redirect("/");
  return ctx;
}

export const MODULES = ["conversation", "tasks", "deliverables", "approvals", "costs", "money", "marketing"] as const;
export type Module = (typeof MODULES)[number];
export const LEVELS = ["none", "view", "propose", "edit"] as const;
export type Level = (typeof LEVELS)[number];

export const MODULE_LABELS: Record<Module, string> = {
  conversation: "Conversation",
  tasks: "Tasks",
  deliverables: "Deliverables",
  approvals: "Approvals",
  costs: "AI costs",
  money: "Money",
  marketing: "Marketing",
};

/** What a new collaborator starts with, before the founder changes it. */
export const DEFAULT_LEVEL: Record<Module, Level> = {
  conversation: "edit",
  tasks: "edit",
  deliverables: "view",
  approvals: "propose",
  costs: "none",
  money: "none",
  marketing: "edit",
};
