import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkKey, cleanOptions, findVenture, type PostKind } from "@/lib/inbox";

/**
 * The private link outside work sessions use to talk to the Studio Inbox.
 * Every call needs "Authorization: Bearer <inbox key>" (made in Studio Settings).
 *
 * GET  /api/inbox[?source_ref=...]  ventures, answered decisions not yet collected, open decisions
 * POST /api/inbox {action:"post", kind, venture?, title, body?, options?, recommended?, why?, cost_aud?, source_ref?, external_key?}
 * POST /api/inbox {action:"picked_up", ids:[...]}   mark answers as collected
 * POST /api/inbox {action:"withdraw", external_key}  take back a decision that no longer matters
 */
export const dynamic = "force-dynamic";

const KINDS: PostKind[] = ["update", "decision", "morning", "build"];
const deny = () => NextResponse.json({ error: "Not allowed" }, { status: 401 });

export async function GET(req: Request) {
  if (!(await checkKey(req))) return deny();
  const admin = createAdminClient();
  const ref = new URL(req.url).searchParams.get("source_ref");
  const answered = admin
    .from("studio_posts")
    .select("id,external_key,source_ref,venture_id,title,options,answer,answer_note,answered_at,ventures(name)")
    .eq("kind", "decision")
    .eq("status", "answered")
    .is("picked_up_at", null)
    .order("answered_at");
  const open = admin.from("studio_posts").select("id,external_key,source_ref,venture_id,title,created_at").eq("kind", "decision").eq("status", "open").order("created_at");
  const [{ data: ventures }, { data: a }, { data: o }] = await Promise.all([
    admin.from("ventures").select("id,name,stage,status").neq("status", "archived").order("created_at"),
    ref ? answered.eq("source_ref", ref) : answered,
    ref ? open.eq("source_ref", ref) : open,
  ]);
  return NextResponse.json({ ventures: ventures ?? [], answers: a ?? [], open: o ?? [] });
}

export async function POST(req: Request) {
  if (!(await checkKey(req))) return deny();
  let input: Record<string, unknown>;
  try {
    input = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Send JSON" }, { status: 400 });
  }
  const admin = createAdminClient();
  const action = String(input.action ?? "post");

  if (action === "picked_up") {
    const ids = Array.isArray(input.ids) ? input.ids.map(String).slice(0, 100) : [];
    if (ids.length) await admin.from("studio_posts").update({ picked_up_at: new Date().toISOString() }).in("id", ids).eq("status", "answered");
    return NextResponse.json({ ok: true, count: ids.length });
  }

  if (action === "withdraw") {
    const key = String(input.external_key ?? "").trim();
    if (!key) return NextResponse.json({ error: "external_key needed" }, { status: 400 });
    await admin.from("studio_posts").update({ status: "withdrawn" }).eq("external_key", key).eq("status", "open");
    revalidatePath("/", "layout");
    return NextResponse.json({ ok: true });
  }

  const kind = String(input.kind ?? "") as PostKind;
  const title = String(input.title ?? "").trim().slice(0, 200);
  if (!KINDS.includes(kind) || !title) return NextResponse.json({ error: "kind (update, decision, morning, build) and title are needed" }, { status: 400 });
  const options = kind === "decision" ? (cleanOptions(input.options) ?? ["Yes", "No"]) : null;
  const rec = Number(input.recommended);
  const venture_id = await findVenture(admin, input.venture);
  if (input.venture && !venture_id && kind !== "morning" && kind !== "build") {
    return NextResponse.json({ error: `No single venture matches "${String(input.venture)}". Use GET to see the venture names.` }, { status: 400 });
  }
  const row = {
    kind,
    venture_id,
    source: "thread" as const,
    source_ref: input.source_ref ? String(input.source_ref).slice(0, 200) : null,
    title,
    body: input.body ? String(input.body).slice(0, 20_000) : null,
    options,
    recommended: options && Number.isInteger(rec) && rec >= 0 && rec < options.length ? rec : null,
    why: input.why ? String(input.why).slice(0, 600) : null,
    cost_aud: Number(input.cost_aud) > 0 ? Number(input.cost_aud) : null,
  };
  const key = input.external_key ? String(input.external_key).slice(0, 200) : null;

  if (key) {
    const { data: existing } = await admin.from("studio_posts").select("id,status,answer").eq("external_key", key).maybeSingle();
    if (existing) {
      // Already answered: keep the answer and say so, rather than asking again.
      if (existing.status === "answered") return NextResponse.json({ id: existing.id, status: "answered", answer: existing.answer });
      await admin.from("studio_posts").update({ ...row, status: "open" }).eq("id", existing.id);
      revalidatePath("/", "layout");
      return NextResponse.json({ id: existing.id, status: "open", updated: true });
    }
  }
  const { data, error } = await admin.from("studio_posts").insert({ ...row, external_key: key }).select("id").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  revalidatePath("/", "layout");
  return NextResponse.json({ id: data.id, status: kind === "decision" ? "open" : "posted" });
}
