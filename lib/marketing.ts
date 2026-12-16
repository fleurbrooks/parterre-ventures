/** Marketing for one venture: brand kit, plan, a calendar of posts and a log. Shared helpers. */

export const CHANNELS = ["Instagram", "Facebook", "TikTok", "Pinterest", "Email", "Website", "In person", "Other"] as const;

export type PostStatus = "idea" | "draft" | "ready" | "posted";
export const POST_STATUS: Record<PostStatus, string> = { idea: "Idea", draft: "Draft", ready: "Ready to post", posted: "Posted" };

export type Post = {
  id: string;
  title: string;
  channel: string;
  caption: string | null;
  visual_note: string | null;
  media: string[];
  scheduled_for: string | null;
  status: PostStatus;
  posted_url: string | null;
  added_by_type: "person" | "pm";
};
export type BrandKit = {
  tagline: string | null;
  colours: { hex: string; name?: string }[];
  heading_font: string | null;
  body_font: string | null;
  voice: string | null;
  audience: string | null;
  avoid: string | null;
  logo_file_id: string | null;
  canva_url: string | null;
};
export type Plan = {
  goal: string | null;
  audiences: string | null;
  channels: string[];
  messages: string | null;
  campaigns: { name: string; starts?: string; ends?: string; goal?: string }[];
};
export type LogEntry = { id: string; happened_on: string; title: string; channel: string | null; result: string | null; post_id: string | null };

/** The Studio works in Brisbane time (no daylight saving: UTC+10). */
export const TZ = "Australia/Brisbane";
const OFFSET = "+10:00";

/** "2026-01-05" for a moment, in Brisbane. */
export function brisbaneDate(d: Date | string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d));
}
/** "19:00" for a moment, in Brisbane. */
export function brisbaneTime(d: Date | string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(d));
}
/** A Brisbane date and time to a stored moment. */
export function fromBrisbane(date: string, time?: string | null): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const t = time && /^\d{2}:\d{2}$/.test(time) ? time : "09:00";
  const d = new Date(`${date}T${t}:00${OFFSET}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
/** Add days to a "YYYY-MM-DD" date. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** The Monday of the week holding this date. */
export function mondayOf(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  return addDays(date, -((d.getUTCDay() + 6) % 7));
}
export function dayLabel(date: string, style: "short" | "long" = "short"): string {
  const d = new Date(`${date}T12:00:00Z`);
  return new Intl.DateTimeFormat("en-AU", style === "short" ? { weekday: "short", day: "numeric", timeZone: "UTC" } : { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(d);
}
export function niceTime(t: string): string {
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}
