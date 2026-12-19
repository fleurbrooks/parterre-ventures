// Your pathway: the parts (modules) of a venture's plan and the small steps inside each.
// Shared by the venture layout, Home, the Team page and the Project Manager.

export type ModuleKind = "numbers" | "creative" | "admin" | "research" | "build" | "people";
export const MODULE_KINDS: ModuleKind[] = ["numbers", "creative", "admin", "research", "build", "people"];

export type Step = {
  id: string;
  module_id: string;
  title: string;
  why: string | null;
  minutes: number | null;
  owner_label: string | null;
  /** The person who has taken it on, once they have (after the step-guides update). */
  owner_user_id?: string | null;
  done: boolean;
  position: number;
};
export type PathModule = {
  id: string;
  title: string;
  summary: string | null;
  kind: ModuleKind;
  expert: string | null;
  position: number;
  steps: Step[];
};

/** The AI team. Keys match the Project Manager's specialists. */
export const EXPERTS: Record<string, { name: string; short: string; angle: string; color: string }> = {
  pm: { name: "Project Manager", short: "PM", angle: "Runs the plan, briefs the experts and keeps every step moving.", color: "#2F6B67" },
  research: { name: "Research expert", short: "Re", angle: "Who the customers are, what they want, and what competitors do. Separates evidence from guesswork.", color: "#1F5560" },
  finance: { name: "Numbers expert", short: "$", angle: "Costs, pricing, margins, cash flow and whether it can pay its way.", color: "#5E6B3A" },
  product: { name: "Product and suppliers expert", short: "Pr", angle: "What you make or offer, how it is made, and who supplies it.", color: "#8A5A2B" },
  brand: { name: "Brand and design expert", short: "Br", angle: "Name, look, voice and packaging, shown as options you can react to.", color: "#7A3B3B" },
  design: { name: "Graphic designer", short: "Gd", angle: "Makes the actual artwork: labels, logos, social graphics, packaging and mockups, ready to print or post.", color: "#A0522D" },
  marketing: { name: "Marketing expert", short: "Mk", angle: "Channels, launch plans and campaigns, with what each costs.", color: "#3D2346" },
  social: { name: "Social media strategist", short: "So", angle: "Content pillars, posting rhythm, captions and small tests to grow an audience.", color: "#6B4E71" },
  operations: { name: "Legal and risk expert", short: "Lr", angle: "Structure, licences, rules, insurance and what needs a professional.", color: "#2C4FA3" },
  property: { name: "Property and planning expert", short: "Pl", angle: "Sites, zoning, approvals, buildings and staging for place-based ventures.", color: "#4A5D3A" },
  challenger: { name: "Challenger", short: "Ch", angle: "Makes the strongest honest case against the plan, and the cheapest test to settle it.", color: "#4F5E62" },
};

/**
 * Who does a step. The AI team does everything it can by default; a person only where it truly
 * needs them: approving spend over the allowance, contacting anyone outside, anything public,
 * signing or registering in their own name, or something physical.
 */
export const TEAM_LABEL = "Your team";
export function isTeamStep(s: { owner_label: string | null; owner_user_id?: string | null }) {
  if (s.owner_user_id) return false;
  const o = (s.owner_label ?? "").trim().toLowerCase();
  if (!o) return true;
  if (o === TEAM_LABEL.toLowerCase() || o.includes("team")) return true;
  return Object.values(EXPERTS).some((e) => o === e.name.toLowerCase()) || /expert|strategist|project manager|challenger|specialist|\bpm\b/.test(o);
}
/** Which AI expert does a team step: the one named on it, or the part's lead. */
export function expertFor(s: { owner_label: string | null }, moduleExpert: string | null): string {
  const o = (s.owner_label ?? "").trim().toLowerCase();
  const named = Object.entries(EXPERTS).find(([, e]) => e.name.toLowerCase() === o);
  return named ? named[0] : moduleExpert && EXPERTS[moduleExpert] ? moduleExpert : "pm";
}

/** Is this person's step? Taken on by them, or named for them by first name. */
export function isMine(s: { owner_label: string | null; owner_user_id?: string | null }, me: { id: string; full_name: string | null; email: string; is_owner?: boolean }) {
  if (s.owner_user_id) return s.owner_user_id === me.id;
  const first = (me.full_name ?? me.email.split("@")[0]).split(" ")[0].toLowerCase();
  const o = (s.owner_label ?? "").trim().toLowerCase();
  return !!o && !isTeamStep(s) && (o === first || o.split(/[\s,&]+/).includes(first) || (!!me.is_owner && (o === "founder" || o === "you")));
}

/** The expert's display name for a part's lead, used when a step is handed to the team. */
export const expertName = (key: string | null) => (EXPERTS[key ?? "pm"] ?? EXPERTS.pm).name;

export const KIND_LABEL: Record<ModuleKind, string> = {
  numbers: "Numbers",
  creative: "Creative",
  admin: "Admin",
  research: "Research",
  build: "Making it",
  people: "People",
};

/** The four ways in on Home: "Where would you like to work today?" */
export const MOODS: { key: string; label: string; kinds: ModuleKind[] | null }[] = [
  { key: "next", label: "Just show me what's next", kinds: null },
  { key: "numbers", label: "I feel like numbers", kinds: ["numbers"] },
  { key: "creative", label: "I feel creative", kinds: ["creative", "build"] },
  { key: "admin", label: "Quick admin or people", kinds: ["admin", "people", "research"] },
];

/** The setup (or revision) questionnaire. */
export const QUESTIONS: { key: string; label: string; hint?: string; options?: string[] }[] = [
  { key: "what", label: "In a sentence or two, what are you building?" },
  { key: "who", label: "Who is it for?", hint: "The people you picture buying or using it." },
  { key: "done", label: "What's already done?", hint: "Names, research, products, accounts, anything at all. 'Nothing yet' is a fine answer." },
  { key: "time", label: "How much time can the team give it each week?", options: ["Under 2 hours", "2 to 5 hours", "5 to 15 hours", "More than 15 hours"] },
  { key: "budget", label: "Roughly what could you spend to get it started?", options: ["Nothing yet", "Under $500", "$500 to $5,000", "$5,000 to $50,000", "More than $50,000"] },
  { key: "energy", label: "What do you enjoy most?", options: ["Numbers and planning", "Design and creative work", "People and selling", "A mix of everything"] },
  { key: "launch", label: "When would you love it to be up and running?", options: ["Within a day", "Within a month", "Within three months", "This year", "No rush"] },
  { key: "worries", label: "Who else is involved, and is there anything you're unsure or worried about?" },
];

export const done = (m: PathModule) => m.steps.filter((s) => s.done).length;
export const isFinished = (m: PathModule) => m.steps.length > 0 && done(m) === m.steps.length;

export function progress(mods: PathModule[]) {
  const total = mods.reduce((n, m) => n + m.steps.length, 0);
  const d = mods.reduce((n, m) => n + done(m), 0);
  return { total, done: d, pct: total ? Math.round((d / total) * 100) : 0 };
}

/** The part to work on now: the first with open steps, in plan order. */
export function currentModule(mods: PathModule[], kinds?: ModuleKind[] | null) {
  return mods.find((m) => !isFinished(m) && (!kinds || kinds.includes(m.kind))) ?? null;
}

export function nextStep(m: PathModule | null) {
  return m?.steps.find((s) => !s.done) ?? null;
}

type Db = {
  from: (t: string) => {
    select: (c: string) => {
      eq: (k: string, v: string) => { order: (c: string) => PromiseLike<{ data: unknown[] | null; error: unknown }> };
    };
  };
};

/** Load a venture's pathway. Before the pathway update is run in the database it finds none. */
export async function loadPathway(db: unknown, ventureId: string): Promise<PathModule[]> {
  const d = db as Db;
  const cols = "id,module_id,title,why,minutes,owner_label,done,position";
  let [mods, steps] = await Promise.all([
    d.from("pathway_modules").select("id,title,summary,kind,expert,position").eq("venture_id", ventureId).order("position"),
    d.from("pathway_steps").select(`${cols},owner_user_id`).eq("venture_id", ventureId).order("position"),
  ]);
  // Before the step-guides update is run there is no owner_user_id column.
  if (steps.error) steps = await d.from("pathway_steps").select(cols).eq("venture_id", ventureId).order("position");
  if (mods.error || steps.error) return [];
  const byModule = new Map<string, Step[]>();
  for (const s of (steps.data ?? []) as Step[]) {
    const list = byModule.get(s.module_id) ?? [];
    list.push(s);
    byModule.set(s.module_id, list);
  }
  return ((mods.data ?? []) as Omit<PathModule, "steps">[]).map((m) => ({ ...m, steps: byModule.get(m.id) ?? [] }));
}

/** The plan the Project Manager proposes, before it is approved. */
export type Proposal = {
  summary: string;
  modules: { title: string; summary: string; kind: ModuleKind; expert: string; steps: { title: string; why: string; minutes: number; owner_label: string }[] }[];
  human_experts: { role: string; when_needed: string; fee_note: string; brief: string }[];
};
