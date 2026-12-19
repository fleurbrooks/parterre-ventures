"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { createDesign, runDesign } from "@/lib/ai/designer";
import { DESIGN_KINDS, IMAGE_SHAPES, type DesignKind } from "@/lib/design";

async function requireDesigner(ventureId: string) {
  const ctx = await requireProfile();
  const access = await ventureAccess(ctx.supabase, ctx.profile, ventureId);
  if (!access.can("marketing", "edit")) redirect(`/ventures/${ventureId}`);
  return { ...ctx, access, admin: createAdminClient() };
}

const str = (fd: FormData, k: string, max = 4000) => String(fd.get(k) ?? "").trim().slice(0, max);

/** Ask the Graphic designer for something. It works in the background; the page shows it when ready. */
export async function requestDesign(ventureId: string, formData: FormData) {
  const { profile, admin } = await requireDesigner(ventureId);
  const brief = str(formData, "brief");
  if (!brief) redirect(`/ventures/${ventureId}/design?problem=brief`);
  const kind = (str(formData, "kind", 20) in DESIGN_KINDS ? str(formData, "kind", 20) : "other") as DesignKind;
  const mode = str(formData, "mode", 10) === "image" ? "image" : "artwork";
  const shape = IMAGE_SHAPES.find((s) => s.key === str(formData, "shape", 20))?.key ?? "square";
  const size = mode === "image" ? shape : str(formData, "size", 120);
  const ref = str(formData, "reference", 40);
  // A reference must be one of this venture's own files.
  let reference: string | null = null;
  if (ref) {
    const { data } = await admin.from("venture_files").select("id").eq("id", ref).eq("venture_id", ventureId).maybeSingle();
    reference = data?.id ?? null;
  }
  let basedOn: string | null = str(formData, "based_on", 40) || null;
  if (basedOn) {
    const { data } = await admin.from("designs").select("id").eq("id", basedOn).eq("venture_id", ventureId).maybeSingle();
    basedOn = data?.id ?? null;
  }
  let id: string;
  try {
    id = await createDesign(admin, ventureId, { kind, mode, brief, size_note: size, count: Number(formData.get("count") ?? 3), reference_file_id: reference, based_on: basedOn }, { id: profile.id, type: "person" });
  } catch {
    redirect(`/ventures/${ventureId}/design?problem=save`);
  }
  after(() => runDesign(id));
  revalidatePath(`/ventures/${ventureId}`, "layout");
  redirect(`/ventures/${ventureId}/design#d-${id}`);
}

/** Try a failed design again. */
export async function retryDesign(ventureId: string, designId: string) {
  const { admin } = await requireDesigner(ventureId);
  const { data } = await admin.from("designs").update({ status: "working", problem: null, updated_at: new Date().toISOString() }).eq("id", designId).eq("venture_id", ventureId).select("id").maybeSingle();
  if (data) after(() => runDesign(designId));
  revalidatePath(`/ventures/${ventureId}/design`);
}

/** Use a design as the venture's logo in the brand kit. */
export async function useAsLogo(ventureId: string, fileId: string) {
  const { admin, profile } = await requireDesigner(ventureId);
  const { data: f } = await admin.from("venture_files").select("id,name").eq("id", fileId).eq("venture_id", ventureId).maybeSingle();
  if (!f) return;
  await admin.from("brand_kits").upsert({ venture_id: ventureId, logo_file_id: f.id, updated_at: new Date().toISOString() });
  await admin.from("activity").insert({ venture_id: ventureId, actor_label: profile.full_name ?? profile.email.split("@")[0], action: `Chose "${f.name}" as the logo` });
  revalidatePath(`/ventures/${ventureId}`, "layout");
}
