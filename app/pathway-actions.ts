"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwner, requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { runProjectManager } from "@/lib/ai/pm";
import { summariseFile } from "@/lib/ai/files";
import type { UploadedFile } from "@/app/actions";
import { runPathwayPlanner } from "@/lib/ai/planner";
import { QUESTIONS, expertName, type Proposal } from "@/lib/pathway";
import { getItem, isFolder } from "@/lib/google/drive";

/** Planning the pathway is for the founder and anyone who can shape the venture's work. */
async function requirePlanner(ventureId: string) {
  const ctx = await requireProfile();
  const access = await ventureAccess(ctx.supabase, ctx.profile, ventureId);
  if (!access.can("tasks", "edit")) redirect(`/ventures/${ventureId}`);
  return { ...ctx, access };
}

const who = (p: { full_name: string | null; email: string }) => p.full_name ?? p.email.split("@")[0];

/** Save the setup (or revision) questionnaire and have the Project Manager draft the pathway. */
export async function saveSetupAnswers(ventureId: string, formData: FormData) {
  const { profile } = await requirePlanner(ventureId);
  const answers: Record<string, string> = {};
  for (const q of QUESTIONS) answers[q.key] = String(formData.get(q.key) ?? "").trim().slice(0, 3000);
  const admin = createAdminClient();
  const { error } = await admin
    .from("ventures")
    .update({ setup_answers: answers, pathway_status: "drafting", pathway_feedback: null, pathway_proposal: null })
    .eq("id", ventureId);
  if (error) redirect(`/ventures/${ventureId}/plan?problem=setup`);
  await admin.from("activity").insert({ venture_id: ventureId, actor_label: who(profile), action: "Answered the pathway questions" });
  after(() => runPathwayPlanner(ventureId));
  revalidatePath(`/ventures/${ventureId}`, "layout");
  redirect(`/ventures/${ventureId}/plan`);
}

/** Keep unsent questionnaire answers as a draft, so a refresh or an app update never loses them. */
export async function saveSetupDraft(ventureId: string, draft: Record<string, string>) {
  await requirePlanner(ventureId);
  const clean: Record<string, string> = {};
  for (const q of QUESTIONS) {
    const val = typeof draft?.[q.key] === "string" ? draft[q.key].slice(0, 3000) : "";
    if (val.trim()) clean[q.key] = val;
  }
  const admin = createAdminClient();
  const { data: v } = await admin.from("ventures").select("setup_answers").eq("id", ventureId).single();
  const current = (v?.setup_answers ?? {}) as Record<string, unknown>;
  await admin
    .from("ventures")
    .update({ setup_answers: { ...current, _draft: clean, _draft_at: new Date().toISOString() } })
    .eq("id", ventureId);
  return { ok: true };
}

/** Ask the Project Manager to redraft its proposal with these changes. */
export async function requestPathwayChanges(ventureId: string, formData: FormData) {
  await requirePlanner(ventureId);
  const feedback = String(formData.get("feedback") ?? "").trim().slice(0, 3000);
  if (!feedback) return;
  const admin = createAdminClient();
  await admin.from("ventures").update({ pathway_status: "drafting", pathway_feedback: feedback }).eq("id", ventureId);
  after(() => runPathwayPlanner(ventureId));
  revalidatePath(`/ventures/${ventureId}`, "layout");
  redirect(`/ventures/${ventureId}/plan`);
}

/** Put the proposed pathway live. Steps already ticked keep their tick when their title matches. */
export async function approvePathway(ventureId: string, formData: FormData) {
  const { supabase, profile } = await requirePlanner(ventureId);
  const admin = createAdminClient();
  const { data: v } = await admin.from("ventures").select("pathway_proposal").eq("id", ventureId).single();
  const proposal = v?.pathway_proposal as Proposal | null;
  if (!proposal?.modules?.length) redirect(`/ventures/${ventureId}/plan`);
  const keep = new Set(formData.getAll("keep").map(String));
  const modules = proposal.modules.filter((_, i) => keep.has(String(i)));
  if (!modules.length) redirect(`/ventures/${ventureId}/plan?problem=empty`);

  const { data: old } = await admin.from("pathway_steps").select("title,done,done_at").eq("venture_id", ventureId).eq("done", true);
  const wasDone = new Map((old ?? []).map((s) => [s.title.trim().toLowerCase(), s.done_at as string | null]));

  await admin.from("pathway_modules").delete().eq("venture_id", ventureId);
  for (const [position, m] of modules.entries()) {
    const { data: row, error } = await admin
      .from("pathway_modules")
      .insert({ venture_id: ventureId, title: m.title, summary: m.summary || null, kind: m.kind, expert: m.expert, position })
      .select("id")
      .single();
    if (error || !row) throw new Error(`The pathway couldn't be saved: ${error?.message ?? "unknown reason"}`);
    if (m.steps.length)
      await admin.from("pathway_steps").insert(
        m.steps.map((s, i) => {
          const key = s.title.trim().toLowerCase();
          return {
            module_id: row.id,
            venture_id: ventureId,
            title: s.title,
            why: s.why || null,
            minutes: s.minutes > 0 ? s.minutes : null,
            owner_label: s.owner_label || null,
            position: i,
            done: wasDone.has(key),
            done_at: wasDone.get(key) ?? null,
          };
        }),
      );
  }
  // Suggested human experts are replaced; ones already engaged or set aside stay.
  await admin.from("human_experts").delete().eq("venture_id", ventureId).eq("status", "suggested");
  if (proposal.human_experts?.length)
    await admin.from("human_experts").insert(
      proposal.human_experts.map((h, position) => ({ venture_id: ventureId, role: h.role, when_needed: h.when_needed, fee_note: h.fee_note, brief: h.brief, position })),
    );

  await admin.from("ventures").update({ pathway_status: "live", pathway_proposal: null, pathway_feedback: null }).eq("id", ventureId);
  await admin.from("activity").insert({ venture_id: ventureId, actor_label: who(profile), action: `Set the pathway: ${modules.map((m) => m.title).join(", ")}` });
  // Tell the Project Manager so it lines up the next steps with the new pathway.
  await supabase.from("messages").insert({
    venture_id: ventureId,
    author_type: "user",
    author_id: profile.id,
    body: `I've set our pathway (${modules.map((m) => m.title).join(", ")}). Please line up the next steps to match it.`,
  });
  after(() => runProjectManager(ventureId));
  revalidatePath(`/ventures/${ventureId}`, "layout");
  redirect(`/ventures/${ventureId}`);
}

/** Tick a pathway step on or off. */
export async function tickStep(ventureId: string, stepId: string, done: boolean) {
  const { supabase, profile } = await requireProfile();
  const { data: s, error } = await supabase
    .from("pathway_steps")
    .update({ done, done_at: done ? new Date().toISOString() : null })
    .eq("id", stepId)
    .eq("venture_id", ventureId)
    .select("title")
    .maybeSingle();
  if (error || !s) return;
  await supabase.from("activity").insert({ venture_id: ventureId, actor_label: who(profile), action: `${done ? "Ticked" : "Reopened"}: ${s.title}` });
  revalidatePath(`/ventures/${ventureId}`, "layout");
}

/** "Let's work here": tell the Project Manager to bring this part forward. */
export async function focusModule(ventureId: string, moduleId: string) {
  const { supabase, profile } = await requireProfile();
  const { data: m } = await supabase.from("pathway_modules").select("title").eq("id", moduleId).eq("venture_id", ventureId).maybeSingle();
  if (!m) return;
  const { error } = await supabase.from("messages").insert({
    venture_id: ventureId,
    author_type: "user",
    author_id: profile.id,
    body: `I'd like to work on "${m.title}" now. Please bring its next steps forward and tell me where to start.`,
  });
  if (error) redirect(`/ventures/${ventureId}/pathway/${moduleId}?problem=send`);
  after(() => runProjectManager(ventureId));
  revalidatePath(`/ventures/${ventureId}`, "layout");
  redirect(`/ventures/${ventureId}/conversation?sent=1#sent`);
}

/** The founder marks a suggested professional as engaged, set aside, or back to suggested. */
export async function setHumanExpert(ventureId: string, id: string, status: "suggested" | "engaged" | "parked") {
  await requireOwner();
  const admin = createAdminClient();
  await admin.from("human_experts").update({ status }).eq("id", id).eq("venture_id", ventureId);
  revalidatePath(`/ventures/${ventureId}/team`);
}

/** A checklist made by hand: one item per line. */
export async function createChecklist(ventureId: string, formData: FormData) {
  await requirePlanner(ventureId);
  const title = String(formData.get("title") ?? "").trim().slice(0, 120);
  const items = String(formData.get("items") ?? "")
    .split("\n")
    .map((l) => l.replace(/^\s*[-*•]\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 60)
    .map((text) => ({ text: text.slice(0, 200), done: false }));
  if (!title || !items.length) return;
  const admin = createAdminClient();
  const { data } = await admin.from("checklists").insert({ venture_id: ventureId, title, items }).select("id").single();
  revalidatePath(`/ventures/${ventureId}`, "layout");
  redirect(data ? `/ventures/${ventureId}/checklists/${data.id}` : `/ventures/${ventureId}/checklists`);
}

export async function toggleChecklistItem(ventureId: string, checklistId: string, index: number) {
  const { supabase } = await requireProfile();
  const { data: c } = await supabase.from("checklists").select("items").eq("id", checklistId).eq("venture_id", ventureId).maybeSingle();
  if (!c) return;
  const items = (c.items ?? []) as { text: string; done: boolean }[];
  if (!items[index]) return;
  items[index] = { ...items[index], done: !items[index].done };
  await supabase.from("checklists").update({ items, updated_at: new Date().toISOString() }).eq("id", checklistId);
  revalidatePath(`/ventures/${ventureId}/checklists/${checklistId}`);
}

export async function deleteChecklist(ventureId: string, checklistId: string) {
  await requireOwner();
  const admin = createAdminClient();
  await admin.from("checklists").delete().eq("id", checklistId).eq("venture_id", ventureId);
  revalidatePath(`/ventures/${ventureId}`, "layout");
  redirect(`/ventures/${ventureId}/checklists`);
}

/** Venture Settings: name, one-liner and colour. */
export async function updateVentureDetails(ventureId: string, formData: FormData) {
  await requireOwner();
  const name = String(formData.get("name") ?? "").trim().slice(0, 80);
  const one_liner = String(formData.get("one_liner") ?? "").trim().slice(0, 200) || null;
  const color = String(formData.get("brand_color") ?? "").trim();
  if (!name) return;
  const admin = createAdminClient();
  await admin
    .from("ventures")
    .update({ name, one_liner, brand_color: /^#[0-9a-f]{6}$/i.test(color) ? color : null, updated_at: new Date().toISOString() })
    .eq("id", ventureId);
  revalidatePath("/", "layout");
  redirect(`/ventures/${ventureId}/settings?saved=1`);
}

/** Pull a Drive folder id out of a pasted link (or take a bare id). */
function folderIdFrom(input: string) {
  const s = input.trim();
  const m = s.match(/\/folders\/([A-Za-z0-9_-]{10,})/) ?? s.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{10,}$/.test(s) ? s : null;
}

/** Link a folder by its link: works for any folder shared with Fleur's Google account, including someone else's. */
export async function linkDriveFolderFromLink(ventureId: string, formData: FormData) {
  await requireOwner();
  const id = folderIdFrom(String(formData.get("link") ?? ""));
  if (!id) redirect(`/ventures/${ventureId}/files/drive?problem=link`);
  let folder;
  try {
    folder = await getItem(id);
  } catch {
    redirect(`/ventures/${ventureId}/files/drive?problem=access`);
  }
  if (!isFolder(folder)) redirect(`/ventures/${ventureId}/files/drive?problem=notfolder`);
  const admin = createAdminClient();
  await admin.from("ventures").update({ drive_folder_id: folder.id, drive_folder_name: folder.name }).eq("id", ventureId);
  await admin.from("activity").insert({ venture_id: ventureId, actor_label: "Fleur", action: `Linked the Google Drive folder "${folder.name}"` });
  revalidatePath(`/ventures/${ventureId}`, "layout");
  redirect(`/ventures/${ventureId}/settings#drive`);
}

/** Ask the PM from the slide-in panel on any page, with photos or files attached if wanted. Stays on the page; the reply appears in the panel. */
export async function askPm(ventureId: string, formData: FormData) {
  const { supabase, profile } = await requireProfile();
  let body = String(formData.get("body") ?? "").trim().slice(0, 20000);
  // Attachments were uploaded straight to the venture's storage from the browser; list them in Files.
  let uploaded: UploadedFile[] = [];
  try {
    const raw = JSON.parse(String(formData.get("files") ?? "[]"));
    if (Array.isArray(raw)) uploaded = (raw as UploadedFile[]).filter((f) => f && typeof f.path === "string" && f.path.startsWith(`${ventureId}/`)).slice(0, 10);
  } catch {
    uploaded = [];
  }
  if (!body && !uploaded.length) return { ok: false };
  let saved: { id: string; name: string; mime: string | null }[] = [];
  if (uploaded.length) {
    const { data, error } = await supabase
      .from("venture_files")
      .insert(
        uploaded.map((f) => ({
          venture_id: ventureId,
          kind: "file",
          name: String(f.name).slice(0, 200),
          storage_path: f.path,
          mime: f.mime || null,
          size_bytes: Number(f.size) || null,
          note: body ? `Attached in the PM chat: ${body.slice(0, 160)}` : "Attached in the PM chat",
          added_by: profile.id,
        })),
      )
      .select("id,name,mime");
    if (error || !data) return { ok: false };
    saved = data as typeof saved;
    if (!body) body = `Here ${saved.length === 1 ? "is a file" : `are ${saved.length} files`} for you to look at.`;
  }
  const where = String(formData.get("where") ?? "").trim().slice(0, 120);
  const names = saved.length ? `\n\n_Attached: ${saved.map((f) => f.name).join(", ")}_` : "";
  const { error } = await supabase.from("messages").insert({
    venture_id: ventureId,
    author_type: "user",
    author_id: profile.id,
    body: `${body}${names}${where ? `\n\n_(Asked while looking at ${where})_` : ""}`,
    ...(saved.length ? { blocks: [{ id: crypto.randomUUID().slice(0, 8), type: "files", items: saved.map((f) => ({ id: f.id, name: f.name, mime: f.mime ?? "" })) }] } : {}),
  });
  if (error) return { ok: false };
  after(async () => {
    // Read the attachments first, so the PM knows what's in them when it replies.
    await Promise.all(saved.map((f) => summariseFile(f.id).catch(() => undefined)));
    await runProjectManager(ventureId);
  });
  revalidatePath(`/ventures/${ventureId}`, "layout");
  return { ok: true };
}

/** Ask the Project Manager to answer now, when a message of yours has gone unanswered. */
export async function nudgePm(ventureId: string) {
  const { supabase, profile } = await requireProfile();
  const access = await ventureAccess(supabase, profile, ventureId);
  if (!access.can("conversation", "edit")) return;
  const admin = createAdminClient();
  await admin.from("ventures").update({ pm_busy: true }).eq("id", ventureId);
  after(() => runProjectManager(ventureId));
  revalidatePath(`/ventures/${ventureId}`, "layout");
}

/** Change a step: reword it, or say who does it. Handing it to the team starts the team on it. */
export async function editStep(ventureId: string, stepId: string, formData: FormData) {
  const { supabase, profile } = await requirePlanner(ventureId);
  const title = String(formData.get("title") ?? "").trim().slice(0, 160);
  const owner = String(formData.get("owner") ?? "").trim().slice(0, 60);
  const { data: s } = await supabase.from("pathway_steps").select("title,owner_label,module_id,pathway_modules(expert)").eq("id", stepId).eq("venture_id", ventureId).maybeSingle();
  if (!s) return;
  const lead = expertName(((s.pathway_modules as unknown as { expert: string | null } | null) ?? { expert: null }).expert);
  const newOwner = owner === "team" ? lead : owner === "me" ? (profile.full_name?.split(" ")[0] ?? who(profile)) : owner || s.owner_label;
  const admin = createAdminClient();
  const ownerId = owner === "me" ? profile.id : owner === "team" ? null : undefined;
  const upd = await admin
    .from("pathway_steps")
    .update({ title: title || s.title, owner_label: newOwner, ...(ownerId !== undefined ? { owner_user_id: ownerId } : {}) })
    .eq("id", stepId)
    .eq("venture_id", ventureId);
  // Before the step-guides update there is no owner_user_id column.
  if (upd.error) await admin.from("pathway_steps").update({ title: title || s.title, owner_label: newOwner }).eq("id", stepId).eq("venture_id", ventureId);
  const changes = [title && title !== s.title ? `renamed it to "${title}"` : "", newOwner !== s.owner_label ? `${owner === "team" ? "handed it to the team" : `gave it to ${newOwner}`}` : ""].filter(Boolean);
  if (!changes.length) return;
  await admin.from("activity").insert({ venture_id: ventureId, actor_label: who(profile), action: `Changed the step "${s.title}": ${changes.join(", ")}` });
  if (owner === "team") {
    await admin.from("messages").insert({
      venture_id: ventureId,
      author_type: "user",
      author_id: profile.id,
      body: `Please have the team do the pathway step "${title || s.title}" now.`,
    });
    after(() => runProjectManager(ventureId));
  }
  revalidatePath(`/ventures/${ventureId}`, "layout");
}

/** Give the team every open step it can do, then start it on them. */
export async function handStepsToTeam(ventureId: string) {
  const { profile } = await requirePlanner(ventureId);
  const { rebalanceSteps } = await import("@/lib/ai/rebalance");
  const moved = await rebalanceSteps(ventureId);
  const admin = createAdminClient();
  await admin.from("activity").insert({ venture_id: ventureId, actor_label: who(profile), action: `Handed ${moved} pathway step${moved === 1 ? "" : "s"} to the team` });
  await admin.from("messages").insert({
    venture_id: ventureId,
    author_type: "user",
    author_id: profile.id,
    body: `I've handed every pathway step the team can do to the team (${moved} moved). Please start on them now, in order, and only come to me for what truly needs a person.`,
  });
  after(() => runProjectManager(ventureId));
  revalidatePath(`/ventures/${ventureId}`, "layout");
}

/** Take a step on: yourself, another member, or the AI team. */
export async function takeStep(ventureId: string, stepId: string, formData: FormData) {
  const { supabase, profile } = await requirePlanner(ventureId);
  const choice = String(formData.get("taker") ?? "");
  const { data: s } = await supabase.from("pathway_steps").select("title,owner_label,pathway_modules(expert)").eq("id", stepId).eq("venture_id", ventureId).maybeSingle();
  if (!s) return;
  const admin = createAdminClient();
  let label: string;
  let userId: string | null = null;
  if (choice === "team") {
    label = expertName(((s.pathway_modules as unknown as { expert: string | null } | null) ?? { expert: null }).expert);
  } else if (choice.startsWith("expert:")) {
    label = expertName(choice.slice(7));
  } else {
    userId = choice.startsWith("user:") ? choice.slice(5) : profile.id;
    const { data: p } = await admin.from("profiles").select("full_name,email").eq("id", userId).maybeSingle();
    if (!p) return;
    label = (p.full_name ?? p.email.split("@")[0]).split(" ")[0];
  }
  const update = await admin.from("pathway_steps").update({ owner_label: label, owner_user_id: userId }).eq("id", stepId).eq("venture_id", ventureId);
  // Before the step-guides update there is no owner_user_id column: keep the name only.
  if (update.error) await admin.from("pathway_steps").update({ owner_label: label }).eq("id", stepId).eq("venture_id", ventureId);
  await admin.from("activity").insert({ venture_id: ventureId, actor_label: who(profile), action: `"${s.title}" is now with ${userId ? label : `the team (${label})`}` });
  if (!userId) {
    await admin.from("messages").insert({ venture_id: ventureId, author_type: "user", author_id: profile.id, body: `Please have the team do the pathway step "${s.title}" now (${label}).` });
    after(() => runProjectManager(ventureId));
  }
  revalidatePath(`/ventures/${ventureId}`, "layout");
  revalidatePath("/my");
}

/** Tick one line of a step's guide. */
export async function tickGuideItem(ventureId: string, stepId: string, index: number) {
  const { supabase } = await requirePlanner(ventureId);
  const { data: s } = await supabase.from("pathway_steps").select("guide_checked").eq("id", stepId).eq("venture_id", ventureId).maybeSingle();
  if (!s) return;
  const set = new Set<number>((s.guide_checked as number[] | null) ?? []);
  if (set.has(index)) set.delete(index);
  else set.add(index);
  await createAdminClient().from("pathway_steps").update({ guide_checked: [...set].sort((a, b) => a - b) }).eq("id", stepId).eq("venture_id", ventureId);
  revalidatePath(`/ventures/${ventureId}/steps/${stepId}`);
}

/** Write the guide again, for example after the step changed. */
export async function rewriteGuide(ventureId: string, stepId: string) {
  await requirePlanner(ventureId);
  await createAdminClient().from("pathway_steps").update({ guide: null, guide_at: null, guide_checked: [] }).eq("id", stepId).eq("venture_id", ventureId);
  revalidatePath(`/ventures/${ventureId}/steps/${stepId}`);
}

/** Ask about a step: it goes to the PM, who answers with the step's expert. */
export async function askAboutStep(ventureId: string, stepId: string, formData: FormData) {
  const { supabase, profile } = await requireProfile();
  const body = String(formData.get("body") ?? "").trim().slice(0, 4000);
  if (!body) return;
  const { data: s } = await supabase.from("pathway_steps").select("title").eq("id", stepId).eq("venture_id", ventureId).maybeSingle();
  if (!s) return;
  const { error } = await supabase.from("messages").insert({ venture_id: ventureId, author_type: "user", author_id: profile.id, body: `About the step "${s.title}": ${body}` });
  if (error) return;
  after(() => runProjectManager(ventureId));
  revalidatePath(`/ventures/${ventureId}`, "layout");
}

/** Ask the PM for fresh tagline options that fit where the venture is up to now. */
export async function brainstormTagline(ventureId: string) {
  const { profile } = await requirePlanner(ventureId);
  const admin = createAdminClient();
  await admin.from("messages").insert({
    venture_id: ventureId,
    author_type: "user",
    author_id: profile.id,
    body: "Let's brainstorm the tagline. Please offer three or four options that fit where we're up to now (I can also write my own), and say in a line why each fits.",
  });
  after(() => runProjectManager(ventureId));
  revalidatePath(`/ventures/${ventureId}`, "layout");
  redirect(`/ventures/${ventureId}/conversation`);
}

/** Have the PM check now that the site matches where things are up to. */
export async function checkAlignment(ventureId: string) {
  await requirePlanner(ventureId);
  const { alignVenture } = await import("@/lib/ai/align");
  after(() => alignVenture(ventureId, true));
  revalidatePath(`/ventures/${ventureId}`, "layout");
  redirect(`/ventures/${ventureId}/conversation`);
}
