"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { personaOf, runExpertChat } from "@/lib/ai/experts";
import { runProjectManager } from "@/lib/ai/pm";
import { EXPERTS } from "@/lib/pathway";

/** Fleur writes to one expert in the Experts room; the expert replies in a minute or so. */
export async function sendExpertMessage(expert: string, formData: FormData) {
  const { supabase } = await requireOwner();
  if (!personaOf(expert)) redirect("/experts");
  const body = String(formData.get("body") ?? "").trim().slice(0, 20000);
  if (!body) return;
  const { error } = await supabase.from("expert_messages").insert({ expert, role: "user", body });
  if (error) redirect(`/experts/${expert}?problem=send`);
  after(() => runExpertChat(expert));
  revalidatePath(`/experts/${expert}`);
  redirect(`/experts/${expert}#latest`);
}

/** Add guidance to an expert's playbook for every venture or chosen ones; optionally have those PMs act on it now. */
export async function addPlaybookNote(expert: string, formData: FormData) {
  const { profile } = await requireOwner();
  if (!personaOf(expert)) redirect("/experts");
  const body = String(formData.get("note") ?? "").trim().slice(0, 1200);
  if (!body) return;
  const scope = String(formData.get("scope") ?? "all");
  const chosen = formData.getAll("ventures").map(String).filter(Boolean);
  if (scope === "some" && !chosen.length) redirect(`/experts/${expert}?problem=choose#playbook`);
  const admin = createAdminClient();
  await admin.from("expert_notes").insert({ expert, body, venture_ids: scope === "some" ? chosen : null });

  if (formData.get("act") === "on") {
    let ids = chosen;
    if (scope !== "some") {
      const { data } = await admin.from("ventures").select("id").in("status", ["active", "pitching"]);
      ids = (data ?? []).map((v) => v.id);
    }
    const name = EXPERTS[expert]?.name ?? "expert";
    for (const id of ids)
      await admin.from("messages").insert({
        venture_id: id,
        author_type: "user",
        author_id: profile.id,
        body: `New guidance from the Studio for our ${name}: "${body}". Please work out whether and how to try it here, and add any steps to the pathway.`,
      });
    after(async () => {
      for (const id of ids) await runProjectManager(id).catch(() => undefined);
    });
  }
  revalidatePath("/experts", "layout");
  redirect(`/experts/${expert}?added=1#playbook`);
}

export async function removePlaybookNote(expert: string, id: string) {
  await requireOwner();
  const admin = createAdminClient();
  await admin.from("expert_notes").delete().eq("id", id).eq("expert", expert);
  revalidatePath("/experts", "layout");
}
