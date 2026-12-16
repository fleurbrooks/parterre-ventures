"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth";

async function save(ids: string[]) {
  const { supabase } = await requireOwner();
  const { error } = await supabase.from("studio_settings").update({ hidden_venture_ids: ids, updated_at: new Date().toISOString() }).eq("id", 1);
  revalidatePath("/", "layout");
  if (error) redirect("/showing?problem=setup");
}

/** Keep the ticked ventures on screen and hide the rest. */
export async function saveShowing(formData: FormData) {
  const all = formData.getAll("all").map(String);
  const shown = new Set(formData.getAll("show").map(String));
  await save(all.filter((id) => !shown.has(id)));
  redirect("/showing?saved=1");
}

/** Bring every venture back. */
export async function showEverything() {
  await save([]);
  redirect("/showing?saved=1");
}
