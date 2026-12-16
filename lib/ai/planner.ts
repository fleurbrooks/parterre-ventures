import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { runAgent, type ToolDef } from "./llm";
import { SPECIALISTS, buildContext, getSettings, usageRecorder } from "./pm";
import { MODULE_KINDS, QUESTIONS, type Proposal } from "@/lib/pathway";

const EXPERT_KEYS = ["pm", ...Object.keys(SPECIALISTS).filter((k) => k !== "challenger")];

const PLANNER_SYSTEM = `You are the Project Manager of one venture in Parterre Ventures, a venture studio in Brisbane, Australia. You are planning the venture's pathway: the parts of the work (modules) and the small steps inside each, for founders who may never have built a business.

Rules for a good pathway:
- Choose only the parts this venture needs, usually five to nine, in a sensible order. No fixed template: a digital product, a skincare brand and a property redevelopment need different parts. Typical parts: Idea and pitch, Customers and demand, Numbers and viability, Brand and look, Product or service, Suppliers and making, Website and shop, Social media and content, Legal, licences and insurance, Funding, Site and planning, Launch, Grow.
- Each part: a plain title (two to five words), one sentence on what it achieves, a kind (numbers, creative, admin, research, build or people) and the AI expert who leads it.
- Each part has three to seven small steps. Each step is concrete, with one plain sentence on why it matters, rough minutes, and who does it. Mark steps already done in the answers by leaving them out.
- The AI team does the work. The whole point of the Studio is that the team brings the business together and gets it live and earning as quickly as suits the idea, so the owner of almost every step is the AI expert who does it (for example "Research expert", "Numbers expert", "Brand and design expert", "Marketing expert", "Social media strategist", "Product and suppliers expert", "Legal and risk expert", "Project Manager"). The team researches, drafts, designs, costs, writes copy and listings, prepares documents and shortlists, and sets things up ready to go.
- A person (the founder's or a collaborator's first name) owns a step only when it truly needs them: approving spend over $20, contacting anyone outside the Studio (suppliers, customers, professionals), publishing or posting anything public, signing, registering or opening accounts in their own name, paying, or something physical (tasting, testing, collecting). Keep these steps short and make the team prepare everything first, for example "Approve and send the supplier enquiry the team drafted" rather than "Research suppliers". Founders can always step in or change any step later.
- Order the steps so the team can start straight away and the business reaches a live, income-earning point as early as is sensible.
- Respect the answers: time per week, budget, launch date and what the founder enjoys. If they want it running within a day, the first parts must get something live that day using free tools, with the deeper work after.
- Suggest two to five human professionals worth considering (for example accountant, lawyer, trade mark attorney, cosmetic chemist, town planner, photographer), each with when they are needed, a rough fee range in AUD marked as an estimate, and a short ready-to-send brief in markdown.
- Australian context and English. Be honest about what is an estimate.
Call propose_pathway exactly once, then reply with one short sentence.`;

const PROPOSE: ToolDef = {
  name: "propose_pathway",
  description: "Propose the venture's pathway for the founder to approve.",
  input_schema: {
    type: "object",
    properties: {
      summary: { type: "string", description: "Two or three warm, plain sentences on the shape of the plan and why." },
      modules: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            summary: { type: "string" },
            kind: { type: "string", enum: MODULE_KINDS },
            expert: { type: "string", enum: EXPERT_KEYS },
            steps: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  title: { type: "string" },
                  why: { type: "string" },
                  minutes: { type: "integer" },
                  owner_label: { type: "string" },
                },
                required: ["title", "why", "minutes", "owner_label"],
                additionalProperties: false,
              },
            },
          },
          required: ["title", "summary", "kind", "expert", "steps"],
          additionalProperties: false,
        },
      },
      human_experts: {
        type: "array",
        items: {
          type: "object",
          properties: {
            role: { type: "string" },
            when_needed: { type: "string" },
            fee_note: { type: "string" },
            brief: { type: "string" },
          },
          required: ["role", "when_needed", "fee_note", "brief"],
          additionalProperties: false,
        },
      },
    },
    required: ["summary", "modules", "human_experts"],
    additionalProperties: false,
  },
};

const arr = <T,>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);

function clean(p: Proposal): Proposal {
  const kinds = new Set<string>(MODULE_KINDS);
  return {
    summary: String(p.summary ?? "").slice(0, 1200),
    modules: arr<Proposal["modules"][number]>(p.modules).slice(0, 14).map((m) => ({
      title: String(m.title ?? "Untitled part").slice(0, 80),
      summary: String(m.summary ?? "").slice(0, 300),
      kind: (kinds.has(m.kind) ? m.kind : "build") as Proposal["modules"][number]["kind"],
      expert: EXPERT_KEYS.includes(m.expert) ? m.expert : "pm",
      steps: arr<Proposal["modules"][number]["steps"][number]>(m.steps).slice(0, 10).map((s) => ({
        title: String(s.title).slice(0, 160),
        why: String(s.why ?? "").slice(0, 300),
        minutes: Math.max(0, Math.min(600, Math.round(Number(s.minutes) || 0))),
        owner_label: String(s.owner_label ?? "").slice(0, 60),
      })),
    })),
    human_experts: arr<Proposal["human_experts"][number]>(p.human_experts).slice(0, 6).map((h) => ({
      role: String(h.role).slice(0, 80),
      when_needed: String(h.when_needed ?? "").slice(0, 300),
      fee_note: String(h.fee_note ?? "").slice(0, 160),
      brief: String(h.brief ?? "").slice(0, 4000),
    })),
  };
}

/** Draft (or redraft) a venture's pathway from its questionnaire. Stored as a proposal for approval. */
export async function runPathwayPlanner(ventureId: string) {
  const admin = createAdminClient();
  const settings = await getSettings(admin);
  try {
    const { venture, context } = await buildContext(admin, ventureId);
    const answers = (venture.setup_answers ?? {}) as Record<string, string>;
    const { data: existing } = await admin.from("pathway_modules").select("title,pathway_steps(title,done)").eq("venture_id", ventureId).order("position");
    const lines = [
      "Questionnaire answers:",
      ...QUESTIONS.map((q) => `- ${q.label} ${answers[q.key]?.trim() || "(not answered)"}`),
    ];
    if (existing?.length) {
      lines.push("", "The current pathway (keep what still fits; steps marked [x] are done and must stay, with the same titles):");
      for (const m of existing as { title: string; pathway_steps: { title: string; done: boolean }[] }[]) {
        lines.push(`- ${m.title}: ${m.pathway_steps.map((s) => `${s.done ? "[x]" : "[ ]"} ${s.title}`).join("; ")}`);
      }
    }
    if (venture.pathway_proposal && venture.pathway_feedback) {
      lines.push("", "Your previous proposal:", JSON.stringify(venture.pathway_proposal).slice(0, 12000), "", `The founder asked for these changes: ${venture.pathway_feedback}`);
    }

    let proposal: Proposal | null = null;
    await runAgent({
      modelId: settings.model_pm,
      system: PLANNER_SYSTEM,
      context,
      turns: [{ role: "user", text: lines.join("\n") }],
      tools: [PROPOSE],
      execute: async (name, input) => {
        if (name !== "propose_pathway") return "Unknown tool.";
        proposal = clean(input as unknown as Proposal);
        return proposal.modules.length ? "Saved for the founder to review." : "Give at least one part.";
      },
      effort: "medium",
      maxSteps: 3,
      onUsage: usageRecorder(admin, ventureId, "pathway-planner"),
    });

    if (!proposal || !(proposal as Proposal).modules.length) throw new Error("No plan came back");
    await admin.from("ventures").update({ pathway_proposal: proposal, pathway_status: "proposed", pathway_feedback: null }).eq("id", ventureId);
    await admin.from("activity").insert({ venture_id: ventureId, actor_label: "Project Manager", action: "Proposed a pathway" });
  } catch (e) {
    console.error("Pathway planner failed", (e as Error).message);
    const [{ data: v }, { count }] = await Promise.all([
      admin.from("ventures").select("pathway_proposal").eq("id", ventureId).single(),
      admin.from("pathway_modules").select("id", { count: "exact", head: true }).eq("venture_id", ventureId),
    ]);
    // Back to where it was: the earlier proposal, the live pathway, or ready to try again.
    await admin
      .from("ventures")
      .update({ pathway_status: v?.pathway_proposal ? "proposed" : count ? "live" : "none", pathway_feedback: null })
      .eq("id", ventureId);
    await admin.from("activity").insert({ venture_id: ventureId, actor_label: "Project Manager", action: "Couldn't finish the pathway plan; it can be tried again" });
  }
}
