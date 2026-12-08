import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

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
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single();
  if (!profile) redirect("/login");
  return { supabase, profile: profile as Profile };
}

export async function requireOwner() {
  const ctx = await requireProfile();
  if (!ctx.profile.is_owner) redirect("/");
  return ctx;
}

export const MODULES = ["conversation", "tasks", "deliverables", "approvals", "costs"] as const;
export type Module = (typeof MODULES)[number];
export const LEVELS = ["none", "view", "propose", "edit"] as const;
export type Level = (typeof LEVELS)[number];

export const MODULE_LABELS: Record<Module, string> = {
  conversation: "Conversation",
  tasks: "Tasks",
  deliverables: "Deliverables",
  approvals: "Approvals",
  costs: "AI costs",
};
