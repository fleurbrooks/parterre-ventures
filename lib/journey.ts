export const STAGES = [
  { key: "idea", label: "Idea", meaning: "Name the spark and who it helps", goal: "Get the idea clear enough to explain in a sentence." },
  { key: "pitch", label: "Pitch", meaning: "Explain it on one page", goal: "Put the opportunity, the customer and the money on one page." },
  { key: "validate", label: "Validate", meaning: "Prove people want it", goal: "Prove real people want this before spending on it." },
  { key: "brand", label: "Brand and product", meaning: "Make it real and beautiful", goal: "Turn the idea into a finished product with a name and look." },
  { key: "launch", label: "Launch", meaning: "Open the doors", goal: "Make your first sales and learn from them." },
  { key: "grow", label: "Grow", meaning: "Find more of your people", goal: "Find more customers and make it run smoothly." },
] as const;

/** Typical milestones per stage, shown until the Project Manager tailors them to the venture. */
export const DEFAULT_MILESTONES: Record<string, string[]> = {
  idea: ["Describe the idea in one sentence", "Name who it is for", "Say why now"],
  pitch: ["One-page pitch written", "Rough costs to test it", "First three steps agreed"],
  validate: ["Talk to five possible customers", "Check what competitors charge", "Check rules and licences", "Test that people will pay"],
  brand: ["Choose a name and check it is free", "Settle the look and packaging", "Finish the first product", "Set the price"],
  launch: ["Set up a place to sell", "Tell your first customers", "Make the first sale", "Collect first feedback"],
  grow: ["Find the channel that works best", "Make repeat buying easy", "Set monthly goals"],
};
export type Stage = (typeof STAGES)[number]["key"];

export function stageIndex(stage: string | null | undefined) {
  const i = STAGES.findIndex((s) => s.key === stage);
  return i < 0 ? 0 : i;
}

/** Each venture site carries its own accent; these are used until a brand colour is set. */
const ACCENTS = ["#7A3B3B", "#5E6B3A", "#1F5560", "#8A5A2B", "#3D2346", "#2C4FA3", "#6B4E71", "#2F6B67"];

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
