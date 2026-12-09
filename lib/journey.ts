export const STAGES = [
  { key: "idea", label: "Idea" },
  { key: "pitch", label: "Pitch" },
  { key: "validate", label: "Validate" },
  { key: "brand", label: "Brand and product" },
  { key: "launch", label: "Launch" },
  { key: "grow", label: "Grow" },
] as const;
export type Stage = (typeof STAGES)[number]["key"];

export function stageIndex(stage: string | null | undefined) {
  const i = STAGES.findIndex((s) => s.key === stage);
  return i < 0 ? 0 : i;
}

/** Each venture site carries its own accent; these are used until a brand colour is set. */
const ACCENTS = ["#7A3B3B", "#5E6B3A", "#1F5560", "#8A5A2B", "#3D2346", "#2C4FA3", "#6B4E71", "#2F4A3A"];

export function accentFor(v: { id: string; brand_color?: string | null }) {
  if (v.brand_color && /^#[0-9a-f]{6}$/i.test(v.brand_color)) return v.brand_color;
  let h = 0;
  for (const c of v.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return ACCENTS[h % ACCENTS.length];
}

export function greeting(now = new Date()) {
  const hour = Number(
    new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Brisbane", hour: "numeric", hourCycle: "h23" }).format(now),
  );
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

export function firstName(p: { full_name: string | null; email: string }) {
  return (p.full_name ?? p.email.split("@")[0]).split(" ")[0];
}
