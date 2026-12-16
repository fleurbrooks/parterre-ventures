import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export type PostKind = "update" | "decision" | "morning" | "build";

export interface Post {
  id: string;
  kind: PostKind;
  venture_id: string | null;
  source: "pm" | "thread" | "studio";
  source_ref: string | null;
  external_key: string | null;
  title: string;
  body: string | null;
  options: string[] | null;
  recommended: number | null;
  why: string | null;
  cost_aud: number | null;
  status: "open" | "answered" | "withdrawn";
  answer: string | null;
  answer_note: string | null;
  answered_at: string | null;
  picked_up_at: string | null;
  created_at: string;
  ventures?: { name: string; brand_color?: string | null } | null;
}

export const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

/** A fresh key for outside work sessions. Only its hash is stored. */
export function newKey() {
  const key = `pv_${randomBytes(24).toString("base64url")}`;
  return { key, hash: hashKey(key), hint: key.slice(-4) };
}

/** Check the Bearer key on a request against the stored hash. */
export async function checkKey(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const key = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!key) return false;
  const admin = createAdminClient();
  const { data } = await admin.from("studio_settings").select("inbox_key_hash").eq("id", 1).maybeSingle();
  const stored = data?.inbox_key_hash as string | null | undefined;
  if (!stored) return false;
  const a = Buffer.from(hashKey(key), "hex");
  const b = Buffer.from(stored, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Find a venture by id or by (part of) its name. */
export async function findVenture(admin: ReturnType<typeof createAdminClient>, ref: unknown): Promise<string | null> {
  const s = String(ref ?? "").trim();
  if (!s) return null;
  const { data } = await admin.from("ventures").select("id,name").neq("status", "archived");
  const list = data ?? [];
  const exact = list.find((v) => v.id === s || v.name.toLowerCase() === s.toLowerCase());
  if (exact) return exact.id;
  const part = list.filter((v) => v.name.toLowerCase().includes(s.toLowerCase()) || s.toLowerCase().includes(v.name.toLowerCase()));
  return part.length === 1 ? part[0].id : null;
}

export function cleanOptions(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const opts = v.map((o) => String(o ?? "").trim().slice(0, 80)).filter(Boolean).slice(0, 4);
  return opts.length >= 2 ? opts : null;
}
