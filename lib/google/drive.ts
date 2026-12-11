import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Google Drive for the Studio. Fleur connects her Google account once (owner only);
 * each venture links one Drive folder. Every read and write here is checked to sit
 * inside that venture's folder before it happens, so a venture's Project Manager
 * never reaches anything else in her Drive. Nothing here shares or deletes files.
 */

export const DRIVE_SCOPES = ["openid", "email", "https://www.googleapis.com/auth/drive"];
const FOLDER = "application/vnd.google-apps.folder";
const GDOC = "application/vnd.google-apps.document";
const GSHEET = "application/vnd.google-apps.spreadsheet";
const GSLIDES = "application/vnd.google-apps.presentation";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const MAX_READ_CHARS = 60_000;

export function driveConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function redirectUri() {
  const site = process.env.NEXT_PUBLIC_SITE_URL || "https://parterreventures.com";
  return `${site.replace(/\/$/, "")}/api/google/callback`;
}

// The sign-in token is encrypted with a key derived from the Google client secret,
// so a copy of the database alone can't be used to reach Drive.
function key() {
  return createHash("sha256").update(`parterre-drive:${process.env.GOOGLE_CLIENT_SECRET ?? ""}`).digest();
}
export function seal(text: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64")).join(".");
}
function unseal(sealed: string) {
  const [iv, tag, enc] = sealed.split(".").map((s) => Buffer.from(s, "base64"));
  const d = createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}

export async function getConnection() {
  const admin = createAdminClient();
  const { data, error } = await admin.from("google_connection").select("email,refresh_token_enc,connected_at").eq("id", 1).maybeSingle();
  if (error || !data) return null;
  return data as { email: string; refresh_token_enc: string; connected_at: string };
}

let cached: { token: string; expires: number } | null = null;

export class DriveNotConnected extends Error {}

async function accessToken(): Promise<string> {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  const conn = await getConnection();
  if (!conn || !driveConfigured()) throw new DriveNotConnected("Google Drive is not connected.");
  let refresh: string;
  try {
    refresh = unseal(conn.refresh_token_enc);
  } catch {
    throw new DriveNotConnected("Google Drive needs to be connected again in Settings.");
  }
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      refresh_token: refresh,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new DriveNotConnected("Google Drive needs to be connected again in Settings.");
  const j = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: j.access_token, expires: Date.now() + j.expires_in * 1000 };
  return j.access_token;
}

export function forgetToken() {
  cached = null;
}

async function call(url: string, init: RequestInit = {}) {
  const token = await accessToken();
  const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${token}` } });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Google Drive said ${res.status}: ${detail.slice(0, 200)}`);
  }
  return res;
}

export interface DriveItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
  size?: string;
  parents?: string[];
}
const FIELDS = "id,name,mimeType,modifiedTime,webViewLink,size,parents";

export function isFolder(i: DriveItem) {
  return i.mimeType === FOLDER;
}

export function kindLabel(mime: string) {
  if (mime === FOLDER) return "Folder";
  if (mime === GDOC) return "Google Doc";
  if (mime === GSHEET) return "Google Sheet";
  if (mime === GSLIDES) return "Google Slides";
  if (mime === "application/pdf") return "PDF";
  if (mime.startsWith("image/")) return "Image";
  if (mime.startsWith("text/")) return "Text";
  return "File";
}

export async function getItem(id: string): Promise<DriveItem> {
  const res = await call(`${API}/files/${encodeURIComponent(id)}?fields=${FIELDS}&supportsAllDrives=true`);
  return (await res.json()) as DriveItem;
}

/** List what is directly inside a folder (newest first). Pass foldersOnly for the folder chooser. */
export async function listChildren(folderId: string, opts: { foldersOnly?: boolean } = {}): Promise<DriveItem[]> {
  const q = [`'${folderId.replace(/'/g, "")}' in parents`, "trashed = false", opts.foldersOnly ? `mimeType = '${FOLDER}'` : ""]
    .filter(Boolean)
    .join(" and ");
  const params = new URLSearchParams({
    q,
    fields: `files(${FIELDS})`,
    pageSize: "100",
    orderBy: opts.foldersOnly ? "name" : "folder,modifiedTime desc",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  });
  const res = await call(`${API}/files?${params}`);
  return ((await res.json()) as { files: DriveItem[] }).files;
}

/** Folders other people have shared with the connected Google account ("Shared with me"). */
export async function listSharedFolders(): Promise<DriveItem[]> {
  const params = new URLSearchParams({
    q: `sharedWithMe = true and mimeType = '${FOLDER}' and trashed = false`,
    fields: `files(${FIELDS})`,
    pageSize: "100",
    orderBy: "name",
  });
  const res = await call(`${API}/files?${params}`);
  return ((await res.json()) as { files: DriveItem[] }).files;
}

/** Is this file or folder the venture's folder, or somewhere inside it? */
export async function isInside(itemId: string, rootId: string): Promise<boolean> {
  let frontier = [itemId];
  const seen = new Set<string>();
  for (let depth = 0; depth < 25 && frontier.length; depth++) {
    const next: string[] = [];
    for (const id of frontier) {
      if (id === rootId) return true;
      if (seen.has(id)) continue;
      seen.add(id);
      const item = await getItem(id).catch(() => null);
      next.push(...(item?.parents ?? []));
    }
    frontier = next;
  }
  return false;
}

export async function assertInside(itemId: string, rootId: string) {
  if (!(await isInside(itemId, rootId))) throw new Error("That file is not in this venture's Drive folder.");
  return getItem(itemId);
}

/** Read a file's text. Google Docs come back as markdown, Sheets as CSV, Slides as text. */
export async function readText(itemId: string, rootId: string): Promise<{ item: DriveItem; text: string }> {
  const item = await assertInside(itemId, rootId);
  let res: Response;
  if (item.mimeType === GDOC) res = await call(`${API}/files/${item.id}/export?mimeType=${encodeURIComponent("text/markdown")}`);
  else if (item.mimeType === GSHEET) res = await call(`${API}/files/${item.id}/export?mimeType=${encodeURIComponent("text/csv")}`);
  else if (item.mimeType === GSLIDES) res = await call(`${API}/files/${item.id}/export?mimeType=${encodeURIComponent("text/plain")}`);
  else if (item.mimeType.startsWith("text/") || /\.(md|txt|csv|json)$/i.test(item.name)) res = await call(`${API}/files/${item.id}?alt=media&supportsAllDrives=true`);
  else return { item, text: `(${kindLabel(item.mimeType)}: this kind of file can't be read as text yet.)` };
  const text = await res.text();
  return { item, text: text.length > MAX_READ_CHARS ? `${text.slice(0, MAX_READ_CHARS)}\n\n…(cut: the file is longer)` : text };
}

function multipart(meta: Record<string, unknown>, body: string, mime: string) {
  const boundary = `parterre${randomBytes(8).toString("hex")}`;
  const payload =
    `--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
    `--${boundary}\r\ncontent-type: ${mime}; charset=UTF-8\r\n\r\n${body}\r\n--${boundary}--`;
  return { payload, contentType: `multipart/related; boundary=${boundary}` };
}

/** Create a file inside the venture's folder (or a folder within it). A "doc" becomes a Google Doc from markdown. */
export async function createFile(rootId: string, opts: { name: string; content: string; as: "doc" | "text"; folderId?: string }) {
  const parent = opts.folderId && opts.folderId !== rootId ? (await assertInside(opts.folderId, rootId)).id : rootId;
  const meta =
    opts.as === "doc"
      ? { name: opts.name.replace(/\.md$/i, ""), parents: [parent], mimeType: GDOC }
      : { name: opts.name, parents: [parent] };
  const mime = opts.as === "doc" ? "text/markdown" : opts.name.endsWith(".csv") ? "text/csv" : opts.name.endsWith(".md") ? "text/markdown" : "text/plain";
  const { payload, contentType } = multipart(meta, opts.content, mime);
  const res = await call(`${UPLOAD}/files?uploadType=multipart&supportsAllDrives=true&fields=${FIELDS}`, {
    method: "POST",
    headers: { "content-type": contentType },
    body: payload,
  });
  return (await res.json()) as DriveItem;
}

/** Replace a file's content. Drive keeps the earlier version in the file's version history. */
export async function updateFile(itemId: string, rootId: string, content: string) {
  const item = await assertInside(itemId, rootId);
  if (isFolder(item)) throw new Error("That is a folder, not a file.");
  if (item.mimeType === GSHEET || item.mimeType === GSLIDES) throw new Error("Sheets and Slides can't be rewritten yet; create a new file instead.");
  const mime = item.mimeType === GDOC || item.name.endsWith(".md") ? "text/markdown" : item.name.endsWith(".csv") ? "text/csv" : item.mimeType.startsWith("text/") ? item.mimeType : "";
  if (!mime) throw new Error("Only Google Docs and text files can be rewritten.");
  const res = await call(`${UPLOAD}/files/${item.id}?uploadType=media&supportsAllDrives=true&fields=${FIELDS}`, {
    method: "PATCH",
    headers: { "content-type": `${mime}; charset=UTF-8` },
    body: content,
  });
  return (await res.json()) as DriveItem;
}

export async function createFolder(name: string, parentId: string) {
  const res = await call(`${API}/files?supportsAllDrives=true&fields=${FIELDS}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, mimeType: FOLDER, parents: [parentId] }),
  });
  return (await res.json()) as DriveItem;
}

/** A short outline of a venture's folder for the Project Manager: top level plus one level down. */
export async function outline(rootId: string, limit = 40): Promise<string[]> {
  const top = await listChildren(rootId);
  const lines: string[] = [];
  for (const i of top) {
    if (lines.length >= limit) break;
    lines.push(`- ${kindLabel(i.mimeType)}: ${i.name} id=${i.id}`);
    if (isFolder(i)) {
      const inner = await listChildren(i.id).catch(() => []);
      for (const j of inner.slice(0, 10)) lines.push(`  - ${kindLabel(j.mimeType)}: ${j.name} id=${j.id}`);
      if (inner.length > 10) lines.push(`  - …and ${inner.length - 10} more (use drive_list)`);
    }
  }
  if (top.length > lines.length) lines.push("- …more (use drive_list)");
  return lines;
}

/** Tell Google to forget the Studio's access (used when disconnecting). */
export async function revokeConnection() {
  const conn = await getConnection();
  if (!conn) return;
  const token = unseal(conn.refresh_token_enc);
  await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token }),
  });
}
