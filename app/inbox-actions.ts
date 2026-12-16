"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth";
import { newKey } from "@/lib/inbox";

/** Fleur answers a decision in the Inbox: one of its options, or her own words. */
export async function answerDecision(postId: string, option: string | null, formData: FormData) {
  const { supabase, profile } = await requireOwner();
  const own = String(formData.get("own") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();
  const answer = (option ?? own).slice(0, 2000);
  if (!answer) return;
  const { data: post, error } = await supabase
    .from("studio_posts")
    .update({
      status: "answered",
      answer,
      answer_note: option ? note || null : null,
      answered_by: profile.id,
      answered_at: new Date().toISOString(),
      picked_up_at: null,
    })
    .eq("id", postId)
    .eq("kind", "decision")
    .select("venture_id,title")
    .single();
  if (error || !post) throw new Error("Could not save your answer.");
  if (post.venture_id) {
    await supabase.from("activity").insert({ venture_id: post.venture_id, actor_label: profile.full_name ?? profile.email, action: `answered "${post.title}": ${answer.slice(0, 120)}` });
  }
  revalidatePath("/", "layout");
}

/** Change an answer that hasn't been acted on yet. */
export async function reopenDecision(postId: string) {
  const { supabase } = await requireOwner();
  await supabase
    .from("studio_posts")
    .update({ status: "open", answer: null, answer_note: null, answered_by: null, answered_at: null })
    .eq("id", postId)
    .eq("status", "answered")
    .is("picked_up_at", null);
  revalidatePath("/", "layout");
}

/** Make a new key for outside work sessions. It is shown once, then only its last four characters. */
export async function createInboxKey() {
  const { supabase } = await requireOwner();
  const { key, hash, hint } = newKey();
  const { error } = await supabase.from("studio_settings").update({ inbox_key_hash: hash, inbox_key_hint: hint }).eq("id", 1);
  if (error) redirect("/settings?inbox=db#inbox");
  (await cookies()).set("inbox_key", key, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/settings" });
  redirect("/settings?inbox=new#inbox");
}

export async function revokeInboxKey() {
  const { supabase } = await requireOwner();
  await supabase.from("studio_settings").update({ inbox_key_hash: null, inbox_key_hint: null }).eq("id", 1);
  (await cookies()).delete({ name: "inbox_key", path: "/settings" });
  redirect("/settings?inbox=off#inbox");
}
