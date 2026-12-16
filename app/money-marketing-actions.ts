"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile, type Module } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { cleanDrivers, TEMPLATES, type Template } from "@/lib/money";
import { CHANNELS, fromBrisbane, type PostStatus } from "@/lib/marketing";
import type { UploadedFile } from "@/app/actions";

/** Spending above this needs Fleur's yes (her standing rule), unless she adds it herself. */
const APPROVAL_OVER_AUD = 20;

async function requireLevel(ventureId: string, module: Module, level: "propose" | "edit") {
  const ctx = await requireProfile();
  const access = await ventureAccess(ctx.supabase, ctx.profile, ventureId);
  if (!access.can(module, level)) redirect(`/ventures/${ventureId}`);
  return { ...ctx, access, admin: createAdminClient() };
}

const who = (p: { full_name: string | null; email: string }) => p.full_name ?? p.email.split("@")[0];
const str = (fd: FormData, k: string, max = 2000) => String(fd.get(k) ?? "").trim().slice(0, max);
const opt = (fd: FormData, k: string, max = 2000) => str(fd, k, max) || null;
const money = (fd: FormData, k: string) => {
  const n = Number(String(fd.get(k) ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
};
const KINDS = ["one_off", "monthly", "income"] as const;
const STATUSES = ["planned", "approved", "paid", "declined"] as const;
const pick = <T extends string>(v: string, list: readonly T[], fallback: T): T => ((list as readonly string[]).includes(v) ? (v as T) : fallback);

function refreshMoney(ventureId: string) {
  revalidatePath(`/ventures/${ventureId}`, "layout");
  revalidatePath("/");
}

// ── Money ──────────────────────────────────────────────

/** Add a cost or income. Costs over $20 from anyone but the founder go to her approvals as well. */
export async function addFinanceItem(ventureId: string, formData: FormData) {
  const { profile, access, admin } = await requireLevel(ventureId, "money", "propose");
  const title = str(formData, "title", 200);
  if (!title) return;
  const kind = pick(str(formData, "kind"), KINDS, "one_off");
  const amount = money(formData, "amount");
  let status = pick(str(formData, "status"), STATUSES, "planned");
  if (!access.isOwner && status !== "paid") status = "planned";
  if (!access.isOwner && status === "paid" && amount > APPROVAL_OVER_AUD && kind !== "income") status = "planned";

  let approval_id: string | null = null;
  if (!access.isOwner && kind !== "income" && amount > APPROVAL_OVER_AUD) {
    const { data } = await admin
      .from("approvals")
      .insert({
        venture_id: ventureId,
        title: `${kind === "monthly" ? "Monthly cost" : "Spend"}: ${title}`,
        detail: opt(formData, "note"),
        est_cost_aud: amount,
        consequences: `Added in Money by ${who(profile)}${kind === "monthly" ? ", charged every month" : ""}.`,
        proposed_by_type: "user",
        proposed_by: profile.id,
      })
      .select("id")
      .single();
    approval_id = data?.id ?? null;
  }
  await admin.from("finance_items").insert({
    venture_id: ventureId,
    title,
    kind,
    category: opt(formData, "category", 60),
    amount_aud: amount,
    status,
    spent_on: opt(formData, "spent_on", 10),
    note: opt(formData, "note"),
    approval_id,
    added_by: profile.id,
  });
  await admin.from("activity").insert({ venture_id: ventureId, actor_label: who(profile), action: `Added to Money: ${title}` });
  refreshMoney(ventureId);
}

export async function updateFinanceItem(ventureId: string, itemId: string, formData: FormData) {
  const { access, admin } = await requireLevel(ventureId, "money", "edit");
  const { data: cur } = await admin.from("finance_items").select("status,amount_aud").eq("id", itemId).eq("venture_id", ventureId).maybeSingle();
  if (!cur) return;
  const update: Record<string, unknown> = {
    title: str(formData, "title", 200) || undefined,
    category: opt(formData, "category", 60),
    note: opt(formData, "note"),
    spent_on: opt(formData, "spent_on", 10),
    updated_at: new Date().toISOString(),
  };
  // Amounts already agreed, and the status, are the founder's to change.
  if (access.isOwner || cur.status === "planned") update.amount_aud = money(formData, "amount");
  if (access.isOwner && formData.has("status")) update.status = pick(str(formData, "status"), STATUSES, cur.status);
  else if (formData.get("status") === "paid" && cur.status === "approved") update.status = "paid";
  await admin.from("finance_items").update(update).eq("id", itemId).eq("venture_id", ventureId);
  refreshMoney(ventureId);
}

export async function setFinanceStatus(ventureId: string, itemId: string, status: string) {
  const { access, admin } = await requireLevel(ventureId, "money", "edit");
  const next = pick(status, STATUSES, "planned");
  const { data: cur } = await admin.from("finance_items").select("status").eq("id", itemId).eq("venture_id", ventureId).maybeSingle();
  if (!cur) return;
  if (!access.isOwner && !(cur.status === "approved" && next === "paid")) return;
  await admin
    .from("finance_items")
    .update({ status: next, ...(next === "paid" ? { spent_on: new Date().toISOString().slice(0, 10) } : {}), updated_at: new Date().toISOString() })
    .eq("id", itemId)
    .eq("venture_id", ventureId);
  refreshMoney(ventureId);
}

export async function setFinanceStatusForm(ventureId: string, itemId: string, formData: FormData) {
  await setFinanceStatus(ventureId, itemId, String(formData.get("status") ?? ""));
}

export async function removeFinanceItem(ventureId: string, itemId: string) {
  const { access, admin } = await requireLevel(ventureId, "money", "edit");
  const { data: cur } = await admin.from("finance_items").select("status,approval_id").eq("id", itemId).eq("venture_id", ventureId).maybeSingle();
  if (!cur) return;
  if (!access.isOwner && cur.status !== "planned") return;
  if (cur.approval_id) await admin.from("approvals").delete().eq("id", cur.approval_id).eq("status", "pending");
  await admin.from("finance_items").delete().eq("id", itemId).eq("venture_id", ventureId);
  refreshMoney(ventureId);
}

/** Save the projection as the sliders move. */
export async function saveFinanceModel(ventureId: string, input: { template: string; drivers: unknown; budget_aud?: number | null }) {
  const { admin } = await requireLevel(ventureId, "money", "edit");
  const template = pick(input.template, TEMPLATES.map((t) => t.key), "product") as Template;
  const budget = Number(input.budget_aud);
  const { error } = await admin.from("finance_models").upsert({
    venture_id: ventureId,
    template,
    drivers: cleanDrivers(input.drivers, template),
    budget_aud: Number.isFinite(budget) && budget > 0 ? budget : null,
    updated_at: new Date().toISOString(),
  });
  revalidatePath(`/ventures/${ventureId}`, "layout");
  return { ok: !error };
}

// ── Marketing ──────────────────────────────────────────

export async function saveBrandKit(ventureId: string, formData: FormData) {
  const { profile, admin } = await requireLevel(ventureId, "marketing", "edit");
  const colours = formData
    .getAll("colour")
    .map((c, i) => ({ hex: String(c).trim(), name: String(formData.getAll("colour_name")[i] ?? "").trim().slice(0, 40) }))
    .filter((c) => /^#[0-9a-f]{6}$/i.test(c.hex) && !(c.hex.toLowerCase() === "#ffffff" && !c.name))
    .slice(0, 6);
  const canva = str(formData, "canva_url", 500);
  await admin.from("brand_kits").upsert({
    venture_id: ventureId,
    tagline: opt(formData, "tagline", 200),
    colours,
    heading_font: opt(formData, "heading_font", 60),
    body_font: opt(formData, "body_font", 60),
    voice: opt(formData, "voice"),
    audience: opt(formData, "audience"),
    avoid: opt(formData, "avoid"),
    canva_url: /^https:\/\//.test(canva) ? canva : null,
    updated_at: new Date().toISOString(),
  });
  await admin.from("activity").insert({ venture_id: ventureId, actor_label: who(profile), action: "Updated the brand kit" });
  revalidatePath(`/ventures/${ventureId}`, "layout");
  redirect(`/ventures/${ventureId}/marketing?saved=brand`);
}

export async function saveMarketingPlan(ventureId: string, formData: FormData) {
  const { profile, admin } = await requireLevel(ventureId, "marketing", "edit");
  const names = formData.getAll("campaign_name").map(String);
  const campaigns = names
    .map((name, i) => ({
      name: name.trim().slice(0, 120),
      starts: String(formData.getAll("campaign_starts")[i] ?? "").slice(0, 10) || undefined,
      ends: String(formData.getAll("campaign_ends")[i] ?? "").slice(0, 10) || undefined,
      goal: String(formData.getAll("campaign_goal")[i] ?? "").trim().slice(0, 300) || undefined,
    }))
    .filter((c) => c.name)
    .slice(0, 12);
  await admin.from("marketing_plans").upsert({
    venture_id: ventureId,
    goal: opt(formData, "goal"),
    audiences: opt(formData, "audiences"),
    channels: formData.getAll("channels").map(String).filter((c) => c).slice(0, 12),
    messages: opt(formData, "messages", 4000),
    campaigns,
    updated_at: new Date().toISOString(),
  });
  await admin.from("activity").insert({ venture_id: ventureId, actor_label: who(profile), action: "Updated the marketing plan" });
  revalidatePath(`/ventures/${ventureId}`, "layout");
  redirect(`/ventures/${ventureId}/marketing?saved=plan`);
}

function postFields(formData: FormData) {
  const date = str(formData, "date", 10);
  return {
    title: str(formData, "title", 200),
    channel: pick(str(formData, "channel"), CHANNELS, "Instagram"),
    caption: opt(formData, "caption", 5000),
    visual_note: opt(formData, "visual_note", 1000),
    scheduled_for: date ? fromBrisbane(date, str(formData, "time", 5)) : null,
    status: pick(str(formData, "status"), ["idea", "draft", "ready", "posted"] as const, "draft") as PostStatus,
  };
}

export async function createPost(ventureId: string, formData: FormData) {
  const { admin } = await requireLevel(ventureId, "marketing", "edit");
  const f = postFields(formData);
  if (!f.title) return;
  const { data } = await admin
    .from("posts")
    .insert({ venture_id: ventureId, ...f, status: f.status === "posted" ? "draft" : f.status })
    .select("id")
    .single();
  revalidatePath(`/ventures/${ventureId}`, "layout");
  if (formData.get("open") && data?.id) redirect(`/ventures/${ventureId}/marketing/posts/${data.id}`);
}

export async function updatePost(ventureId: string, postId: string, formData: FormData) {
  const { admin } = await requireLevel(ventureId, "marketing", "edit");
  const f = postFields(formData);
  const { data: cur } = await admin.from("posts").select("status").eq("id", postId).eq("venture_id", ventureId).maybeSingle();
  if (!cur || !f.title) return;
  // Marking as posted goes through markPosted so it reaches the log.
  const status = f.status === "posted" && cur.status !== "posted" ? cur.status : f.status;
  await admin
    .from("posts")
    .update({ ...f, status, updated_at: new Date().toISOString() })
    .eq("id", postId)
    .eq("venture_id", ventureId);
  revalidatePath(`/ventures/${ventureId}`, "layout");
  redirect(`/ventures/${ventureId}/marketing/posts/${postId}?saved=1`);
}

/** Drag on the calendar: move a post to another day, keeping its time. date null = back to unscheduled ideas. */
export async function movePost(ventureId: string, postId: string, date: string | null) {
  const { admin } = await requireLevel(ventureId, "marketing", "edit");
  const { data: cur } = await admin.from("posts").select("scheduled_for").eq("id", postId).eq("venture_id", ventureId).maybeSingle();
  if (!cur) return { ok: false };
  const time = cur.scheduled_for
    ? new Intl.DateTimeFormat("en-GB", { timeZone: "Australia/Brisbane", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(cur.scheduled_for))
    : null;
  const scheduled_for = date ? fromBrisbane(date, time) : null;
  const { error } = await admin.from("posts").update({ scheduled_for, updated_at: new Date().toISOString() }).eq("id", postId).eq("venture_id", ventureId);
  revalidatePath(`/ventures/${ventureId}/marketing`);
  return { ok: !error };
}

export async function markPosted(ventureId: string, postId: string, formData: FormData) {
  const { profile, admin } = await requireLevel(ventureId, "marketing", "edit");
  const { data: p } = await admin.from("posts").select("title,channel,scheduled_for").eq("id", postId).eq("venture_id", ventureId).maybeSingle();
  if (!p) return;
  const url = str(formData, "posted_url", 500);
  const now = new Date().toISOString();
  await admin
    .from("posts")
    .update({ status: "posted", posted_url: /^https?:\/\//.test(url) ? url : null, scheduled_for: p.scheduled_for ?? now, updated_at: now })
    .eq("id", postId)
    .eq("venture_id", ventureId);
  await admin.from("marketing_log").insert({
    venture_id: ventureId,
    happened_on: new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Brisbane" }).format(new Date()),
    title: p.title,
    channel: p.channel,
    result: opt(formData, "result", 1000),
    post_id: postId,
  });
  await admin.from("activity").insert({ venture_id: ventureId, actor_label: who(profile), action: `Posted: ${p.title}` });
  revalidatePath(`/ventures/${ventureId}`, "layout");
  redirect(`/ventures/${ventureId}/marketing/posts/${postId}?saved=posted`);
}

export async function deletePost(ventureId: string, postId: string) {
  const { admin } = await requireLevel(ventureId, "marketing", "edit");
  await admin.from("posts").delete().eq("id", postId).eq("venture_id", ventureId);
  revalidatePath(`/ventures/${ventureId}`, "layout");
  redirect(`/ventures/${ventureId}/marketing`);
}

/** Images for a post (or the logo), uploaded to the venture's files first. */
export async function attachMarketingFiles(ventureId: string, target: { post?: string; logo?: boolean }, files: UploadedFile[]) {
  const { profile, admin } = await requireLevel(ventureId, "marketing", "edit");
  const clean = files.filter((f) => f.path.startsWith(`${ventureId}/`)).slice(0, 10);
  if (!clean.length) return { ok: false };
  const { data, error } = await admin
    .from("venture_files")
    .insert(
      clean.map((f) => ({
        venture_id: ventureId,
        kind: "file",
        name: f.name.slice(0, 200),
        storage_path: f.path,
        mime: f.mime || null,
        size_bytes: f.size,
        note: target.logo ? "Logo, from the brand kit" : "Image for a post",
        added_by: profile.id,
      })),
    )
    .select("id");
  if (error || !data) return { ok: false };
  const ids = data.map((d) => d.id as string);
  if (target.logo) {
    await admin.from("brand_kits").upsert({ venture_id: ventureId, logo_file_id: ids[0], updated_at: new Date().toISOString() });
  } else if (target.post) {
    const { data: p } = await admin.from("posts").select("media").eq("id", target.post).eq("venture_id", ventureId).maybeSingle();
    if (p) await admin.from("posts").update({ media: [...((p.media as string[]) ?? []), ...ids].slice(0, 10) }).eq("id", target.post);
  }
  revalidatePath(`/ventures/${ventureId}`, "layout");
  return { ok: true };
}

export async function removePostMedia(ventureId: string, postId: string, fileId: string) {
  const { admin } = await requireLevel(ventureId, "marketing", "edit");
  const { data: p } = await admin.from("posts").select("media").eq("id", postId).eq("venture_id", ventureId).maybeSingle();
  if (!p) return;
  await admin.from("posts").update({ media: ((p.media as string[]) ?? []).filter((m) => m !== fileId) }).eq("id", postId);
  revalidatePath(`/ventures/${ventureId}/marketing/posts/${postId}`);
}

export async function addLogEntry(ventureId: string, formData: FormData) {
  const { admin } = await requireLevel(ventureId, "marketing", "edit");
  const title = str(formData, "title", 200);
  if (!title) return;
  const date = str(formData, "happened_on", 10);
  await admin.from("marketing_log").insert({
    venture_id: ventureId,
    title,
    channel: opt(formData, "channel", 40),
    result: opt(formData, "result", 1000),
    ...(/^\d{4}-\d{2}-\d{2}$/.test(date) ? { happened_on: date } : {}),
  });
  revalidatePath(`/ventures/${ventureId}/marketing`);
}

export async function updateLogResult(ventureId: string, logId: string, formData: FormData) {
  const { admin } = await requireLevel(ventureId, "marketing", "edit");
  await admin.from("marketing_log").update({ result: opt(formData, "result", 1000) }).eq("id", logId).eq("venture_id", ventureId);
  revalidatePath(`/ventures/${ventureId}/marketing`);
}

export async function removeLogEntry(ventureId: string, logId: string) {
  const { admin } = await requireLevel(ventureId, "marketing", "edit");
  await admin.from("marketing_log").delete().eq("id", logId).eq("venture_id", ventureId);
  revalidatePath(`/ventures/${ventureId}/marketing`);
}
