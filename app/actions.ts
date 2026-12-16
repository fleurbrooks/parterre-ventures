"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireOwner, requireProfile, MODULES, LEVELS, type Level } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { nameIdea, runProjectManager } from "@/lib/ai/pm";
import { summariseFile } from "@/lib/ai/files";
import { emailEnabled, inviteEmail, sendEmail } from "@/lib/email";
import { accentFor } from "@/lib/journey";
import { MODELS } from "@/lib/ai/models";
import { ventureAccess } from "@/lib/access";
import { parseBlocks, type Responses } from "@/lib/blocks";
import { createFolder, forgetToken, getItem, isFolder, revokeConnection } from "@/lib/google/drive";

/** Capture one idea, or several (one per line), and start a Project Manager on each. */
export async function createVentures(formData: FormData) {
  const { supabase, profile } = await requireOwner();
  const raw = String(formData.get("ideas") ?? "").trim();
  const several = formData.get("several") === "on";
  const ideas = (several ? raw.split(/\n+/) : [raw]).map((s) => s.trim()).filter(Boolean);
  if (!ideas.length) return;

  const ids: string[] = [];
  for (const idea of ideas) {
    const { name, one_liner } = await nameIdea(idea);
    const { data, error } = await supabase
      .from("ventures")
      .insert({ name, one_liner, original_idea: idea, created_by: profile.id, status: "pitching", pm_busy: true })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    ids.push(data.id);
  }
  // The Project Managers keep working after the page returns.
  after(async () => {
    await Promise.all(ids.map((id) => runProjectManager(id, { newVenture: true })));
  });
  revalidatePath("/");
  redirect(ids.length === 1 ? `/ventures/${ids[0]}` : "/");
}

export async function postMessage(ventureId: string, formData: FormData) {
  const { supabase, profile } = await requireProfile();
  const body = String(formData.get("body") ?? "").trim();
  if (!body) return;
  const { error } = await supabase
    .from("messages")
    .insert({ venture_id: ventureId, author_type: "user", author_id: profile.id, body });
  if (error) redirect(`/ventures/${ventureId}/conversation?problem=send`);
  after(() => runProjectManager(ventureId));
  revalidatePath(`/ventures/${ventureId}`, "layout");
  // Always land on the conversation, with the message in view and a clear "sent" note.
  redirect(`/ventures/${ventureId}/conversation?sent=1#sent`);
}

export async function proposeAction(ventureId: string, formData: FormData) {
  const { supabase, profile } = await requireProfile();
  const { error } = await supabase.from("approvals").insert({
    venture_id: ventureId,
    title: String(formData.get("title") ?? "").trim(),
    detail: String(formData.get("detail") ?? "").trim() || null,
    est_cost_aud: Number(formData.get("cost")) || 0,
    consequences: String(formData.get("consequences") ?? "").trim() || null,
    proposed_by_type: "user",
    proposed_by: profile.id,
  });
  if (error) throw new Error("You don't have permission to propose in this venture.");
  revalidatePath(`/ventures/${ventureId}`, "layout");
}

export async function decideApproval(approvalId: string, decision: "approved" | "declined" | "question", formData: FormData) {
  const { supabase, profile } = await requireProfile();
  const note = String(formData.get("note") ?? "").trim() || null;
  const { data: a, error } = await supabase
    .from("approvals")
    .update({ status: decision, decided_by: profile.id, decided_at: new Date().toISOString(), decision_note: note })
    .eq("id", approvalId)
    .select("venture_id,title")
    .single();
  if (error || !a) throw new Error("Could not record the decision.");
  const actor = profile.full_name ?? profile.email;

  const verb = decision === "approved" ? "approved" : decision === "declined" ? "declined" : "has a question about";
  const admin = createAdminClient();
  // A cost added in Money follows its approval (finds nothing before the Money update is run).
  if (decision !== "question")
    await admin.from("finance_items").update({ status: decision, updated_at: new Date().toISOString() }).eq("approval_id", approvalId).eq("status", "planned");
  await admin.from("messages").insert({
    venture_id: a.venture_id,
    author_type: "user",
    author_id: profile.id,
    body: `I ${verb} "${a.title}".${note ? ` ${note}` : ""}`,
  });
  await admin.from("activity").insert({ venture_id: a.venture_id, actor_label: actor, action: `${verb} ${a.title}` });
  after(() => runProjectManager(a.venture_id));
  revalidatePath("/");
  revalidatePath("/approvals");
  revalidatePath(`/ventures/${a.venture_id}`, "layout");
}

export async function setVentureStatus(ventureId: string, status: string) {
  const { supabase } = await requireOwner();
  if (!["active", "paused", "archived"].includes(status)) return;
  await supabase.from("ventures").update({ status, updated_at: new Date().toISOString() }).eq("id", ventureId);
  revalidatePath("/", "layout");
  revalidatePath(`/ventures/${ventureId}`, "layout");
}

const BUCKET = "venture-files";

/**
 * Prepare places to upload files for a venture. The server checks the person may add files,
 * makes sure the storage bucket exists, and hands back one-time upload links, so uploads
 * don't depend on storage rules being set up in the database.
 */
export async function uploadSlots(
  ventureId: string,
  files: { name: string; size: number }[],
): Promise<{ ok: true; slots: { path: string; token: string }[] } | { ok: false; message: string }> {
  const { supabase, profile } = await requireProfile();
  const access = await ventureAccess(supabase, profile, ventureId);
  if (!access.can("conversation", "edit")) return { ok: false, message: "Files can't be added to this venture right now." };
  const admin = createAdminClient();
  const { error: noTable } = await admin.from("venture_files").select("id").limit(1);
  if (noTable) return { ok: false, message: "The database needs its files update first (update-3-files.sql in Supabase)." };
  const { error: missing } = await admin.storage.getBucket(BUCKET);
  if (missing) {
    const { error } = await admin.storage.createBucket(BUCKET, { public: false, fileSizeLimit: "50MB" });
    if (error && !/exists/i.test(error.message)) return { ok: false, message: `File storage isn't ready: ${error.message}` };
  }
  const slots: { path: string; token: string }[] = [];
  for (const f of files.slice(0, 20)) {
    if (f.size > 50 * 1024 * 1024) return { ok: false, message: `${f.name} is over 50 MB.` };
    const safe = f.name.replace(/[^\w.\-]+/g, "-").slice(-80);
    const path = `${ventureId}/${crypto.randomUUID()}-${safe}`;
    const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error || !data) return { ok: false, message: `${f.name} couldn't be prepared for upload: ${error?.message ?? "unknown reason"}` };
    slots.push({ path, token: data.token });
  }
  return { ok: true, slots };
}

const PLACEHOLDER_NAME = "New idea";

function briefFromFiles(files: UploadedFile[]) {
  return `The brief is in the attached ${files.length === 1 ? "file" : "files"}: ${files.map((f) => f.name).join(", ")}.`;
}

/** Save files attached to a brief, so they show in the venture's Files and the Project Manager reads them. */
async function recordBriefFiles(ventureId: string, files: UploadedFile[], profileId: string): Promise<string[]> {
  const clean = files.filter((f) => f.path.startsWith(`${ventureId}/`)).slice(0, 20);
  if (!clean.length) return [];
  const { data, error } = await createAdminClient()
    .from("venture_files")
    .insert(
      clean.map((f) => ({
        venture_id: ventureId,
        kind: "file",
        name: f.name.slice(0, 200),
        storage_path: f.path,
        mime: f.mime || null,
        size_bytes: f.size,
        note: "Part of the brief",
        added_by: profileId,
      })),
    )
    .select("id");
  if (error) throw new Error(`The files uploaded but couldn't be listed in the venture: ${error.message}`);
  return (data ?? []).map((d) => d.id as string);
}

/** First half of starting an idea that comes with files: create the venture so the files have somewhere to go. */
export async function prepareVenture(brief: string): Promise<string> {
  const { supabase, profile } = await requireOwner();
  const text = brief.trim();
  const { name, one_liner } = text ? await nameIdea(text) : { name: PLACEHOLDER_NAME, one_liner: "" };
  const { data, error } = await supabase
    .from("ventures")
    .insert({ name, one_liner, original_idea: text || "(brief to follow in the attached files)", created_by: profile.id, status: "pitching", pm_busy: true })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id;
}

/** Second half: record the uploaded brief files, read them closely, then start the Project Manager. */
export async function launchVenture(ventureId: string, files: UploadedFile[]) {
  const { profile } = await requireOwner();
  const admin = createAdminClient();
  const { data: v } = await admin.from("ventures").select("name,original_idea").eq("id", ventureId).maybeSingle();
  if (!v) throw new Error("Venture not found.");
  if (v.original_idea.startsWith("(brief to follow")) {
    await admin.from("ventures").update({ original_idea: briefFromFiles(files) }).eq("id", ventureId);
  }
  const added = await recordBriefFiles(ventureId, files, profile.id);
  after(async () => {
    await Promise.all(added.map((fid) => summariseFile(fid, { brief: true }).catch(() => undefined)));
    if (v.name === PLACEHOLDER_NAME) {
      const { data: read } = await admin.from("venture_files").select("summary").in("id", added);
      const gist = (read ?? []).map((r) => r.summary ?? "").join("\n\n").slice(0, 4000);
      if (gist.trim()) {
        const { name, one_liner } = await nameIdea(gist);
        await admin.from("ventures").update({ name, one_liner }).eq("id", ventureId);
      }
    }
    await runProjectManager(ventureId, { newVenture: true });
  });
  revalidatePath("/", "layout");
  redirect(`/ventures/${ventureId}`);
}

/**
 * Add to a venture's brief without starting over: new words, new files, or both. Everything
 * already done stays; the Project Manager reads the update and adjusts the plan.
 */
export async function updateBrief(ventureId: string, formData: FormData, files: UploadedFile[] = []) {
  const { supabase, profile } = await requireProfile();
  const access = await ventureAccess(supabase, profile, ventureId);
  if (!access.can("conversation", "edit")) throw new Error("Not allowed.");
  const text = String(formData.get("brief") ?? "").trim();
  if (!text && !files.length) return;
  const admin = createAdminClient();
  const { data: v } = await admin.from("ventures").select("original_idea").eq("id", ventureId).maybeSingle();
  if (!v) throw new Error("Venture not found.");
  const who = profile.full_name ?? profile.email;
  const stamp = new Date().toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Brisbane" });
  const addition = [text, files.length ? briefFromFiles(files) : ""].filter(Boolean).join("\n\n");
  await admin
    .from("ventures")
    .update({ original_idea: `${v.original_idea}\n\nBrief update from ${who}, ${stamp}:\n${addition}`, updated_at: new Date().toISOString() })
    .eq("id", ventureId);
  const added = await recordBriefFiles(ventureId, files, profile.id);
  await admin.from("messages").insert({
    venture_id: ventureId,
    author_type: "user",
    author_id: profile.id,
    body: `**Updated the brief.**\n\n${addition}\n\nPlease read this alongside the original brief and adjust the plan, steps and documents to match.`,
  });
  await admin.from("activity").insert({ venture_id: ventureId, actor_label: who, action: "Updated the brief" });
  after(async () => {
    await Promise.all(added.map((fid) => summariseFile(fid, { brief: true }).catch(() => undefined)));
    await runProjectManager(ventureId);
  });
  revalidatePath(`/ventures/${ventureId}`, "layout");
  redirect(`/ventures/${ventureId}/conversation?sent=1#sent`);
}

/**
 * Start a venture again from a new brief. Its files and links stay; its steps, conversation,
 * documents, suggestions, milestones and open proposals are cleared, and the Project Manager
 * writes a fresh pitch from the new brief and the files.
 */
export async function restartVenture(ventureId: string, formData: FormData, files: UploadedFile[] = []) {
  const { profile } = await requireOwner();
  const typed = String(formData.get("brief") ?? "").trim();
  if (!typed && !files.length) return;
  const brief = typed || briefFromFiles(files);
  const name = String(formData.get("name") ?? "").trim();
  const keepDocs = formData.get("keep_docs") === "on";
  const admin = createAdminClient();
  const { data: v } = await admin.from("ventures").select("id,name").eq("id", ventureId).maybeSingle();
  if (!v) throw new Error("Venture not found.");
  const clear = (table: string) => admin.from(table).delete().eq("venture_id", ventureId);
  await Promise.all([
    clear("messages"),
    clear("tasks"),
    clear("suggestions"),
    clear("milestones"), // table added with the guided home; harmless if absent
    admin.from("approvals").delete().eq("venture_id", ventureId).eq("status", "pending"),
    keepDocs ? Promise.resolve() : clear("deliverables"),
  ]);
  await admin
    .from("ventures")
    .update({
      ...(name ? { name } : {}),
      original_idea: brief,
      stage: "idea",
      headline: null,
      pm_note: null,
      status: "pitching",
      pm_busy: true,
      updated_at: new Date().toISOString(),
    })
    .eq("id", ventureId);
  await admin.from("activity").insert({ venture_id: ventureId, actor_label: "Fleur", action: "Restarted with a new brief" });
  const added = await recordBriefFiles(ventureId, files, profile.id);
  after(async () => {
    await Promise.all(added.map((fid) => summariseFile(fid, { brief: true }).catch(() => undefined)));
    await runProjectManager(ventureId, { newVenture: true });
  });
  revalidatePath("/", "layout");
  redirect(`/ventures/${ventureId}`);
}

/** Delete a venture for good: its steps, conversation, documents and uploaded files. */
export async function deleteVenture(ventureId: string, formData: FormData) {
  await requireOwner();
  const admin = createAdminClient();
  const { data: v } = await admin.from("ventures").select("id,name").eq("id", ventureId).maybeSingle();
  if (!v) redirect("/manage");
  if (String(formData.get("confirm") ?? "").trim().toLowerCase() !== String(v.name).trim().toLowerCase()) {
    redirect(`/manage?problem=confirm&v=${ventureId}#v-${ventureId}`);
  }
  const { data: files } = await admin.from("venture_files").select("storage_path").eq("venture_id", ventureId).not("storage_path", "is", null);
  const paths = (files ?? []).map((f) => f.storage_path as string).filter(Boolean);
  if (paths.length) await admin.storage.from("venture-files").remove(paths);
  const { error } = await admin.from("ventures").delete().eq("id", ventureId);
  if (error) throw new Error("Could not delete the venture.");
  revalidatePath("/", "layout");
  redirect(`/manage?deleted=${encodeURIComponent(v.name)}`);
}

export async function setTaskStatus(ventureId: string, taskId: string, status: string) {
  const { supabase, profile } = await requireProfile();
  if (!["todo", "doing", "waiting", "done"].includes(status)) return;
  const { data: t } = await supabase
    .from("tasks")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", taskId)
    .eq("venture_id", ventureId)
    .select("title")
    .maybeSingle();
  if (t) {
    const word = status === "done" ? "Finished" : status === "doing" ? "Started" : "Moved to up next";
    await supabase.from("activity").insert({ venture_id: ventureId, actor_label: profile.full_name ?? profile.email, action: `${word}: ${t.title}` });
  }
  revalidatePath(`/ventures/${ventureId}`, "layout");
}

/** Comment or give feedback on one step of work. The Project Manager replies in the same discussion. */
export async function commentOnTask(ventureId: string, taskId: string, formData: FormData) {
  const { supabase, profile } = await requireProfile();
  const body = String(formData.get("body") ?? "").trim();
  if (!body) return;
  const { error } = await supabase
    .from("messages")
    .insert({ venture_id: ventureId, task_id: taskId, author_type: "user", author_id: profile.id, body });
  if (error) redirect(`/ventures/${ventureId}/work/${taskId}?problem=send`);
  after(() => runProjectManager(ventureId, { taskId }));
  revalidatePath(`/ventures/${ventureId}`, "layout");
  redirect(`/ventures/${ventureId}/work/${taskId}?sent=1#sent`);
}

/** Edit a step's title, brief or owner directly. */
export async function updateTask(ventureId: string, taskId: string, formData: FormData) {
  const { supabase, profile } = await requireProfile();
  const title = String(formData.get("title") ?? "").trim();
  if (!title) return;
  const detail = String(formData.get("detail") ?? "").trim() || null;
  const owner_label = String(formData.get("owner_label") ?? "").trim() || null;
  const { error } = await supabase
    .from("tasks")
    .update({ title, detail, owner_label, updated_at: new Date().toISOString() })
    .eq("id", taskId)
    .eq("venture_id", ventureId);
  if (error) throw new Error("Could not save the changes.");
  await supabase.from("activity").insert({ venture_id: ventureId, actor_label: profile.full_name ?? profile.email, action: `Edited: ${title}` });
  revalidatePath(`/ventures/${ventureId}`, "layout");
}

export async function updateStudioSettings(formData: FormData) {
  const { supabase } = await requireOwner();
  const valid = (v: FormDataEntryValue | null) => MODELS.some((m) => m.id === v);
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const key of ["model_pm", "model_specialist", "model_quick"]) {
    const v = formData.get(key);
    if (valid(v)) update[key] = v;
  }
  const cap = Number(formData.get("monthly_ai_cap_usd"));
  if (cap > 0) update.monthly_ai_cap_usd = cap;
  await supabase.from("studio_settings").update(update).eq("id", 1);

  // Per-venture caps
  for (const [k, v] of formData.entries()) {
    if (k.startsWith("cap:") && Number(v) > 0) {
      await supabase.from("ventures").update({ monthly_ai_cap_usd: Number(v) }).eq("id", k.slice(4));
    }
  }
  revalidatePath("/settings");
}

function readPermissions(formData: FormData) {
  const perms: Record<string, Level> = {};
  for (const m of MODULES) {
    const v = String(formData.get(`perm:${m}`) ?? "none") as Level;
    perms[m] = (LEVELS as readonly string[]).includes(v) ? v : "none";
  }
  return perms;
}

type Admin = ReturnType<typeof createAdminClient>;

async function requestOrigin() {
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
}

/**
 * Make a one-time join link for someone and, when branded email is on, email it in the
 * venture's look. New people get an invite link; anyone else gets a fresh sign-in link,
 * so adding or re-adding someone always sends them a way in.
 */
async function sendJoinLink(admin: Admin, opts: { email: string; userId?: string; ventureId: string; inviter: string }) {
  const origin = await requestOrigin();
  const next = encodeURIComponent("/settings?welcome=1");
  let userId = opts.userId;
  let link: string;
  if (!userId) {
    const { data, error } = await admin.auth.admin.generateLink({ type: "invite", email: opts.email });
    if (error || !data.user) throw new Error(error?.message ?? "Could not create the invitation.");
    userId = data.user.id;
    link = `${origin}/auth/confirm?token_hash=${encodeURIComponent(data.properties.hashed_token)}&type=invite&next=${next}`;
  } else {
    // Let them back in if they were removed earlier.
    await admin.auth.admin.updateUserById(userId, { ban_duration: "none" });
    const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: opts.email });
    if (error) throw new Error(error.message);
    link = `${origin}/auth/confirm?token_hash=${encodeURIComponent(data.properties.hashed_token)}&type=email&next=${next}`;
  }
  let emailed = false;
  if (emailEnabled()) {
    const { data: v } = await admin.from("ventures").select("id,name,brand_color").eq("id", opts.ventureId).single();
    if (v) {
      const mail = inviteEmail({ ventureName: v.name, accent: accentFor(v), inviter: opts.inviter, link, siteUrl: origin });
      await sendEmail(opts.email, mail.subject, mail.html, `${v.name} via Parterre`);
      emailed = true;
    }
  }
  return { userId, link, emailed };
}

async function showInviteResult(email: string, link: string, emailed: boolean) {
  const jar = await cookies();
  jar.set("invite_result", JSON.stringify({ email, link, emailed }), {
    httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/settings",
  });
}

export async function inviteCollaborator(formData: FormData) {
  const { supabase, profile } = await requireOwner();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const ventureId = String(formData.get("venture_id") ?? "");
  if (!email || !ventureId) return;
  const admin = createAdminClient();
  const { data: existing } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
  const inviter = (profile.full_name ?? "Fleur").split(" ")[0];
  const { userId, link, emailed } = await sendJoinLink(admin, { email, userId: existing?.id, ventureId, inviter });
  const { error } = await supabase
    .from("venture_members")
    .upsert({ venture_id: ventureId, user_id: userId, permissions: readPermissions(formData) });
  if (error) throw new Error("Could not add them to the venture.");
  await showInviteResult(email, link, emailed);
  revalidatePath("/settings");
}

/** Send a collaborator a fresh invitation and sign-in link. */
export async function resendInvite(ventureId: string, userId: string) {
  const { profile } = await requireOwner();
  const admin = createAdminClient();
  const { data: p } = await admin.from("profiles").select("email").eq("id", userId).single();
  if (!p) throw new Error("Person not found.");
  const inviter = (profile.full_name ?? "Fleur").split(" ")[0];
  const { link, emailed } = await sendJoinLink(admin, { email: p.email, userId, ventureId, inviter });
  await showInviteResult(p.email, link, emailed);
  revalidatePath("/settings");
}

/** Set or change your own password, so you can sign in without waiting for an email. */
export async function setPassword(formData: FormData) {
  const { supabase } = await requireProfile();
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) redirect("/settings?pw=short");
  const { error } = await supabase.auth.updateUser({ password });
  redirect(error ? "/settings?pw=error" : "/settings?pw=ok");
}

export async function updateMember(ventureId: string, userId: string, formData: FormData) {
  const { supabase } = await requireOwner();
  await supabase
    .from("venture_members")
    .update({ permissions: readPermissions(formData) })
    .eq("venture_id", ventureId)
    .eq("user_id", userId);
  revalidatePath("/settings");
}

export async function removeMember(ventureId: string, userId: string) {
  const { supabase } = await requireOwner();
  await supabase.from("venture_members").delete().eq("venture_id", ventureId).eq("user_id", userId);
  // Removed from their last venture: block sign-in completely (their past messages stay).
  // Adding them again lifts the block and sends a fresh invitation.
  const admin = createAdminClient();
  const [{ count }, { data: p }] = await Promise.all([
    admin.from("venture_members").select("venture_id", { count: "exact", head: true }).eq("user_id", userId),
    admin.from("profiles").select("is_owner").eq("id", userId).single(),
  ]);
  if (!count && p && !p.is_owner) await admin.auth.admin.updateUserById(userId, { ban_duration: "876000h" });
  revalidatePath("/settings");
}

export async function decideLesson(id: string, approve: boolean) {
  const { supabase } = await requireOwner();
  if (approve) await supabase.from("library_items").update({ approved: true }).eq("id", id);
  else await supabase.from("library_items").delete().eq("id", id);
  revalidatePath("/library");
}

export async function updateName(formData: FormData) {
  const { supabase, profile } = await requireProfile();
  const full_name = String(formData.get("full_name") ?? "").trim();
  const admin = createAdminClient();
  await admin.from("profiles").update({ full_name: full_name || null }).eq("id", profile.id);
  void supabase;
  revalidatePath("/settings");
}

export async function signOut() {
  const { supabase } = await requireProfile();
  await supabase.auth.signOut();
  redirect("/login");
}

/** "Explore this": hand a suggestion to the Project Manager, who picks it up straight away. */
export async function exploreSuggestion(id: string) {
  const { supabase, profile } = await requireProfile();
  const { data: g, error } = await supabase
    .from("suggestions")
    .update({ status: "exploring" })
    .eq("id", id)
    .select("venture_id,title")
    .single();
  if (error || !g) throw new Error("Could not open that suggestion.");
  if (g.venture_id) {
    await supabase
      .from("messages")
      .insert({ venture_id: g.venture_id, author_type: "user", author_id: profile.id, body: `Let's explore this: ${g.title}` });
    after(() => runProjectManager(g.venture_id!));
    revalidatePath(`/ventures/${g.venture_id}`, "layout");
  }
  revalidatePath("/");
}

export async function dismissSuggestion(id: string) {
  const { supabase } = await requireProfile();
  const { data: g } = await supabase.from("suggestions").update({ status: "dismissed" }).eq("id", id).select("venture_id").single();
  revalidatePath(g?.venture_id ? `/ventures/${g.venture_id}` : "/", "layout");
}

/** Reply in the thread under a message. The Project Manager picks it up. */
export async function replyInThread(ventureId: string, parentId: string, formData: FormData) {
  const { supabase, profile } = await requireProfile();
  const body = String(formData.get("body") ?? "").trim();
  if (!body) return;
  // Replies under a message in a step's discussion stay with that step.
  const { data: parent } = await supabase.from("messages").select("*").eq("id", parentId).maybeSingle();
  const taskId: string | undefined = parent?.task_id ?? undefined;
  const { error } = await supabase
    .from("messages")
    .insert({ venture_id: ventureId, author_type: "user", author_id: profile.id, body, parent_id: parentId, ...(taskId ? { task_id: taskId } : {}) });
  if (error) throw new Error("Could not post the reply.");
  after(() => runProjectManager(ventureId, { taskId }));
  revalidatePath(`/ventures/${ventureId}`, "layout");
}

async function loadAnswerable(messageId: string) {
  const ctx = await requireProfile();
  // Reading through the person's own client applies row-level security.
  const { data: m } = await ctx.supabase.from("messages").select("*").eq("id", messageId).maybeSingle();
  if (!m) throw new Error("Message not found.");
  const access = await ventureAccess(ctx.supabase, ctx.profile, m.venture_id);
  if (!access.can("conversation", "edit")) throw new Error("Not allowed.");
  return { ...ctx, m, admin: createAdminClient(), who: ctx.profile.full_name ?? ctx.profile.email };
}

/** Tick or untick one item of a Project Manager checklist. */
export async function toggleCheck(messageId: string, blockId: string, index: number) {
  const { m, admin, who } = await loadAnswerable(messageId);
  const responses = (m.responses ?? {}) as Responses;
  const current = new Set(responses[blockId]?.checked ?? []);
  if (current.has(index)) current.delete(index);
  else current.add(index);
  responses[blockId] = { ...responses[blockId], checked: [...current].sort((a, b) => a - b), by: who };
  await admin.from("messages").update({ responses }).eq("id", messageId);
  revalidatePath(`/ventures/${m.venture_id}`, "layout");
}

/** Accept or decline the Project Manager's offer to rename the venture. */
export async function answerRename(messageId: string, blockId: string, accept: boolean) {
  const { m, admin, who, profile } = await loadAnswerable(messageId);
  if (!profile.is_owner) throw new Error("Not allowed.");
  const block = parseBlocks(m.blocks).find((b) => b.id === blockId);
  if (!block || block.type !== "rename") throw new Error("Unknown suggestion.");
  const responses = (m.responses ?? {}) as Responses;
  if (responses[blockId]?.chose) return;
  responses[blockId] = { chose: accept ? "rename" : "keep", by: who };
  await admin.from("messages").update({ responses }).eq("id", messageId);
  if (accept) {
    await admin
      .from("ventures")
      .update({ name: block.name, ...(block.one_liner ? { one_liner: block.one_liner } : {}), updated_at: new Date().toISOString() })
      .eq("id", m.venture_id);
    await admin.from("activity").insert({ venture_id: m.venture_id, actor_label: who, action: `Renamed the venture to ${block.name}` });
  }
  revalidatePath("/", "layout");
}

/** Rename a venture directly. */
export async function renameVenture(ventureId: string, formData: FormData) {
  const { profile } = await requireOwner();
  const name = String(formData.get("name") ?? "").trim().slice(0, 60);
  if (!name) return;
  const one_liner = String(formData.get("one_liner") ?? "").trim().slice(0, 200);
  const admin = createAdminClient();
  await admin.from("ventures").update({ name, one_liner: one_liner || null, updated_at: new Date().toISOString() }).eq("id", ventureId);
  await admin.from("activity").insert({ venture_id: ventureId, actor_label: profile.full_name ?? profile.email, action: `Renamed the venture to ${name}` });
  revalidatePath("/", "layout");
}

/** Answer a Project Manager question with one tap; it carries on from there. */
export async function chooseOption(messageId: string, blockId: string, option: string) {
  const { m, admin, who, profile } = await loadAnswerable(messageId);
  const block = parseBlocks(m.blocks).find((b) => b.id === blockId);
  if (!block || block.type !== "choice" || !block.options.includes(option)) throw new Error("Unknown option.");
  const responses = (m.responses ?? {}) as Responses;
  responses[blockId] = { chose: option, by: who };
  await admin.from("messages").update({ responses }).eq("id", messageId);
  await admin.from("messages").insert({
    venture_id: m.venture_id,
    author_type: "user",
    author_id: profile.id,
    parent_id: messageId,
    ...(m.task_id ? { task_id: m.task_id } : {}),
    body: `${block.question} → ${option}`,
  });
  after(() => runProjectManager(m.venture_id, { taskId: m.task_id ?? undefined }));
  revalidatePath(`/ventures/${m.venture_id}`, "layout");
}

/**
 * Answer a Project Manager question in your own words, or ask it for different options.
 * Either way it goes into the conversation and the PM carries on from there.
 */
export async function answerChoiceOwn(messageId: string, blockId: string, formData: FormData) {
  const { m, admin, who, profile } = await loadAnswerable(messageId);
  const block = parseBlocks(m.blocks).find((b) => b.id === blockId);
  if (!block || block.type !== "choice") throw new Error("Unknown question.");
  const text = String(formData.get("own") ?? "").trim().slice(0, 2000);
  const more = formData.get("mode") === "more";
  if (!more && !text) return;
  const responses = (m.responses ?? {}) as Responses;
  responses[blockId] = { chose: more ? "Asked for other options" : text, by: who, own: true };
  await admin.from("messages").update({ responses }).eq("id", messageId);
  await admin.from("messages").insert({
    venture_id: m.venture_id,
    author_type: "user",
    author_id: profile.id,
    parent_id: messageId,
    ...(m.task_id ? { task_id: m.task_id } : {}),
    body: more
      ? `${block.question} → None of these quite fit. Please suggest some different options${text ? `. What I have in mind: ${text}` : ""}.`
      : `${block.question} → ${text}`,
  });
  after(() => runProjectManager(m.venture_id, { taskId: m.task_id ?? undefined }));
  revalidatePath(`/ventures/${m.venture_id}`, "layout");
}

export interface UploadedFile {
  path: string;
  name: string;
  mime: string;
  size: number;
}

/** Record files uploaded straight to storage from the browser, then have them read. */
export async function recordUploads(ventureId: string, files: UploadedFile[], note: string, tellPm: boolean) {
  const { supabase, profile } = await requireProfile();
  const clean = files.filter((f) => f.path.startsWith(`${ventureId}/`)).slice(0, 20);
  if (!clean.length) return;
  const { data, error } = await supabase
    .from("venture_files")
    .insert(
      clean.map((f) => ({
        venture_id: ventureId,
        kind: "file",
        name: f.name.slice(0, 200),
        storage_path: f.path,
        mime: f.mime || null,
        size_bytes: f.size,
        note: note.trim() || null,
        added_by: profile.id,
      })),
    )
    .select("id,name");
  if (error || !data) throw new Error(`The files uploaded but couldn't be listed in the venture: ${error?.message ?? "unknown reason"}`);
  if (tellPm) {
    await supabase.from("messages").insert({
      venture_id: ventureId,
      author_type: "user",
      author_id: profile.id,
      body: `Added ${data.length === 1 ? "a file" : `${data.length} files`}: ${data.map((d) => d.name).join(", ")}${note.trim() ? `\n\n${note.trim()}` : ""}`,
    });
  }
  after(async () => {
    await Promise.all(data.map((d) => summariseFile(d.id).catch(() => undefined)));
    if (tellPm) await runProjectManager(ventureId);
  });
  revalidatePath(`/ventures/${ventureId}`, "layout");
}

/** Save a reference link (a website, competitor, supplier, article, inspiration). */
export async function addLink(ventureId: string, formData: FormData) {
  const { supabase, profile } = await requireProfile();
  let url = String(formData.get("url") ?? "").trim();
  if (!url) return;
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  try {
    new URL(url);
  } catch {
    throw new Error("That doesn't look like a web address.");
  }
  const note = String(formData.get("note") ?? "").trim() || null;
  const name = String(formData.get("name") ?? "").trim() || new URL(url).hostname.replace(/^www\./, "");
  const { error } = await supabase
    .from("venture_files")
    .insert({ venture_id: ventureId, kind: "link", name, url, note, added_by: profile.id });
  if (error) throw new Error("Could not save the link.");
  revalidatePath(`/ventures/${ventureId}`, "layout");
}

export async function removeFile(fileId: string) {
  const { supabase } = await requireProfile();
  const { data: f } = await supabase.from("venture_files").select("venture_id,storage_path").eq("id", fileId).maybeSingle();
  if (!f) return;
  const { error } = await supabase.from("venture_files").delete().eq("id", fileId);
  if (error) throw new Error("Could not remove it.");
  if (f.storage_path) await supabase.storage.from("venture-files").remove([f.storage_path]);
  revalidatePath(`/ventures/${f.venture_id}`, "layout");
}

/** Tick a stage milestone on or off from the venture home. */
export async function toggleMilestone(ventureId: string, milestoneId: string, done: boolean) {
  const { supabase, profile } = await requireProfile();
  const { data: m, error } = await supabase
    .from("milestones")
    .update({ done, updated_at: new Date().toISOString() })
    .eq("id", milestoneId)
    .eq("venture_id", ventureId)
    .select("title")
    .maybeSingle();
  if (error || !m) return;
  await supabase.from("activity").insert({ venture_id: ventureId, actor_label: profile.full_name ?? profile.email, action: `${done ? "Reached" : "Reopened"}: ${m.title}` });
  revalidatePath(`/ventures/${ventureId}`, "layout");
}

/** Disconnect Google Drive: Google forgets the Studio's access and the token is deleted. */
export async function disconnectGoogle() {
  await requireOwner();
  const admin = createAdminClient();
  await revokeConnection().catch(() => {});
  await admin.from("google_connection").delete().eq("id", 1);
  forgetToken();
  revalidatePath("/settings");
  redirect("/settings?drive=disconnected#drive");
}

/** Link a Drive folder to a venture (owner only). Its Project Manager works only inside it. */
export async function linkDriveFolder(ventureId: string, folderId: string) {
  await requireOwner();
  const folder = await getItem(folderId);
  if (!isFolder(folder)) throw new Error("Choose a folder.");
  const admin = createAdminClient();
  await admin.from("ventures").update({ drive_folder_id: folder.id, drive_folder_name: folder.name }).eq("id", ventureId);
  await admin.from("activity").insert({ venture_id: ventureId, actor_label: "Fleur", action: `Linked the Google Drive folder "${folder.name}"` });
  revalidatePath(`/ventures/${ventureId}`, "layout");
  redirect(`/ventures/${ventureId}/files#drive`);
}

/** Make a new Drive folder (inside the one being browsed, or My Drive) and link it. */
export async function createAndLinkDriveFolder(ventureId: string, parentId: string, formData: FormData) {
  await requireOwner();
  const name = String(formData.get("name") ?? "").trim().slice(0, 120);
  if (!name) return;
  const folder = await createFolder(name, parentId || "root");
  await linkDriveFolder(ventureId, folder.id);
}

export async function unlinkDriveFolder(ventureId: string) {
  await requireOwner();
  const admin = createAdminClient();
  await admin.from("ventures").update({ drive_folder_id: null, drive_folder_name: null }).eq("id", ventureId);
  await admin.from("activity").insert({ venture_id: ventureId, actor_label: "Fleur", action: "Unlinked the Google Drive folder" });
  revalidatePath(`/ventures/${ventureId}`, "layout");
}
