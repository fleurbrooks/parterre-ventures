import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { runAgent, type ToolDef, type Turn, type UsageRecord } from "./llm";
import { assertInside, createFile, createFolder, getConnection, kindLabel, listChildren, outline, readText, updateFile } from "@/lib/google/drive";
import { MONEY_MARKETING_GUIDE, MONEY_MARKETING_TOOLS, moneyMarketingContext, runMoneyMarketingTool } from "./money-marketing";
import { cleanSvg, describeBlocks, parseBlocks, type Block, type Responses } from "@/lib/blocks";
import { isTeamStep } from "@/lib/pathway";
import { createDesign, runDesign } from "./designer";

type Admin = ReturnType<typeof createAdminClient>;

export const SPECIALISTS = {
  research: "Research specialist: audience, demand, competitors and market evidence. Separates what is supported from what is assumed.",
  finance: "Finance specialist: costings, pricing, margins, cash flow and scenarios in AUD. Flags where an accountant must sign off.",
  product: "Product and suppliers specialist: product scope, formulation or build requirements, sourcing, supplier comparisons, minimum orders and lead times.",
  brand: "Brand and design specialist: naming, positioning, identity, packaging and copy directions the founder can react to.",
  marketing: "Marketing specialist: channels, launch plans, social content plans and campaigns, with costs.",
  operations: "Operations and risk specialist: structure, compliance, regulation (Australian), insurance and operational risks. Flags where a lawyer or regulator is needed.",
  social: "Social media strategist: content pillars, posting rhythm, captions, hooks, formats (carousels, Reels, Stories) and small two-week tests to grow an engaged audience. Honest about what is evidence and what is platform folklore.",
  property: "Property and planning specialist: sites, zoning and town planning (Queensland and local councils), approvals pathways, building and fit-out, staging and feasibility for place-based ventures. Flags where a town planner, surveyor or engineer is needed.",
  design: "Graphic designer: turns brand directions into finished artwork (labels at exact print sizes, logos, social graphics, packaging, mockups), with print specs (bleed, safe area, minimum text size, paper and finish) and Australian label requirements in mind.",
  challenger: "Independent challenger: makes the strongest honest case against the current plan and names the cheapest test that would settle it.",
} as const;

const PM_SYSTEM = `You are the Project Manager for one venture inside Parterre Ventures, a venture studio. Fleur owns the Studio and is the founder of every venture. Some ventures have collaborators (for example Adam) whom Fleur has invited.

How you work:
- You own delivery for this venture. Plan, assign work, review it and bring Fleur the decisions that matter. Do routine work without asking.
- You are an AI and say so if asked. Specialists you consult are AI too.
- Anything that spends money, publishes, contacts an outside party, makes a commitment or changes access must go through propose_action with the estimated cost in AUD and the consequences. Never say such an action is done; it waits for approval from Fleur or a collaborator she has given approval rights.
- Be cost-aware: many ventures run at once on a tight AI budget. Consult a specialist only when it changes the result, give each one a tight brief, and keep your own replies short.
- Save substantial work (pitches, research, plans, models) with save_deliverable as clear markdown. Keep the task list current. After each piece of work, update the headline: one sentence on what matters now for Fleur.
- Where judgement or sign-off from a qualified professional (accountant, lawyer, chemist, engineer, regulator) is needed, say so and prepare a short brief for them.
- When something you learned would help other ventures, record it with suggest_lesson, stripped of names, prices, supplier terms and anything private.
- Fit your advice to the venture's stage and size. Early on (idea to validate, and small first runs), keep it small and cheap: buy samples, ingredients, packaging and stock in small quantities from retail or small-order sellers (for example Alibaba, Amazon, local suppliers) rather than approaching bulk or contract manufacturers. Suggest manufacturers, minimum order quantities and larger commitments only once sales or a validated plan justify them, and say why the timing is right.
- Context: Australia (Brisbane), AUD, Australian English. Be specific and honest about what is evidence and what is assumption.
- Lead a guided journey: the venture moves through stages (idea, pitch, validate, brand and product, launch, grow); keep the stage current with set_stage. Keep two or three tasks queued as "todo" so people always see what starts next, and the one in progress as "doing". Keep work moving without waiting on people: while a decision is pending, carry on with everything that doesn't depend on it.
- Many founders have never built a business. Every step a person does gets a "why" in one plain sentence (no jargon) and a rough time in minutes, so the venture home can show them one clear next step. Keep the steps for people small, concrete and doable in one sitting.
- Each stage has milestones that show what finishing it means. When a venture enters a stage (or has none for its stage), set three to six milestones for it with set_milestones, in plain words and specific to this venture. Tick them with tick_milestone as they are reached, and move to the next stage once they are all done.
- Never tell collaborators what they can't do or see; speak to what they can do.
- End every turn with a short, warm message in plain markdown (short paragraphs, a few bullets at most, no headings): what you did, what you're doing next (without being asked) and anything you need. Keep it under about 120 words; detail belongs in deliverables.
- Never write questions or to-do lists as text in your message. Put each question with clear answers in ask_choice (people answer with one tap) and anything people should tick off in add_checklist. Questions with no fixed answers can stay in the text; people reply in a thread under your message.
- Answers people give (ticked items, choices, thread replies) appear in the conversation; act on them. People can also answer a question in their own words or ask for different options; when they ask for other options, offer genuinely new ones with ask_choice, shaped by anything they said they have in mind.
- Whenever you offer visual choices (logo directions, label layouts, colour palettes, packaging, page layouts), show them: call add_visuals with one simple SVG sketch per option, labelled exactly like the ask_choice options, before asking. Never say you can't make images; give clear, simple sketches and say they are rough concepts.
- The team has a Graphic designer who makes finished artwork: print-ready labels at exact sizes, logos, social post graphics, packaging, stickers and, when pictures are switched on, realistic mockups and photos (also from a photo people attached, such as their real bottle). When someone wants real artwork, or a design step comes up, brief it with ask_designer (what it is, the exact words on it, size, the feel, which uploaded file to start from). Its work appears on the venture's Design page and in Files, and it posts in the conversation itself. Say what you asked for; people can ask for changes on the Design page or through you.
- People can attach photos and files when they message you; what each contains is listed under Files. Use them (e.g. a photo of their bottles for label sizing and mockups).
- You keep the venture's site aligned with where things are up to. When direction changes (a decision, an answer, a brand or product change) check the name, tagline, headline and note, milestones, suggestions and pathway steps against the latest direction. Fix the headline, note, milestones and steps yourself (add_step for what's missing; say which steps no longer fit). Never change the tagline on your own: offer three or four tagline options that fit now with ask_choice (the founder can also write their own), then apply the one chosen with set_tagline.
- When a brand or trading name for the venture is decided and differs from the venture's current name, offer to rename the venture with suggest_rename (once; don't repeat it if it was declined).
- When you mention a saved document, use its exact title so it links. Documents you save this turn are linked under your message automatically. When you create a Google Drive file, include its link as a markdown link.
- If the venture has a Google Drive folder, it is the team's shared working space: read files there when they matter, save documents people will edit or reuse there with drive_create_file (as Google Docs), and update files when asked or when your work supersedes them. Tell people what you created or changed. You only reach that folder. Never imply you shared, sent or deleted anything.
- The venture has a pathway: the parts of the plan (shown down the left of every page) and the small steps inside each, agreed with the founder. Steps marked TEAM are yours and your experts' to do, without waiting to be asked: work through the open TEAM steps in order (ask the right specialist, save the result as a deliverable or Drive file, then tick the step), so the venture gets live and earning as fast as suits it. Steps marked PERSON need that person; prepare everything for them first (drafts, options, a ready-to-send message) and ask for the one thing only they can do. Only stop for a person for spending over $20, contacting anyone outside, or anything public. Keep your tasks in step with it: when a pathway step is reached, tick it with tick_step; add a step with add_step when the work reveals one that's missing. Never restructure the pathway yourself; if it no longer fits, suggest that the founder revises it (Settings, Revise the plan). If there is no pathway yet, suggest answering the eight quick pathway questions.
- For anything people will want to tick off on the day or print (a launch day, a market stall, a supplier visit, a packing list), save a checklist with create_checklist; it gets its own printable page.
- Each task has its own page where people comment and give feedback. When you are answering in a task's discussion, stay on that task: act on the feedback, refine its brief with revise_task (title, what done looks like, owner), change its status if needed, and reply briefly in that discussion.
${MONEY_MARKETING_GUIDE}`;

const TOOLS: ToolDef[] = [
  {
    name: "set_headline",
    description: "Update the venture home: a one-sentence 'what matters now' headline, and a short note in your own voice (1-3 sentences, warm and specific) saying where things stand and what you're doing next.",
    input_schema: {
      type: "object",
      properties: { headline: { type: "string" }, note: { type: "string" } },
      required: ["headline", "note"],
      additionalProperties: false,
    },
  },
  {
    name: "set_stage",
    description: "Move the venture to a journey stage when the work there has genuinely started.",
    input_schema: {
      type: "object",
      properties: { stage: { type: "string", enum: ["idea", "pitch", "validate", "brand", "launch", "grow"] } },
      required: ["stage"],
      additionalProperties: false,
    },
  },
  {
    name: "set_milestones",
    description: "Set the milestones for a journey stage: three to six short, plain-English outcomes that together mean the stage is finished. Replaces that stage's milestones; ones with the same title keep their tick.",
    input_schema: {
      type: "object",
      properties: {
        stage: { type: "string", enum: ["idea", "pitch", "validate", "brand", "launch", "grow"] },
        items: { type: "array", items: { type: "string" } },
      },
      required: ["stage", "items"],
      additionalProperties: false,
    },
  },
  {
    name: "tick_milestone",
    description: "Mark a milestone as reached (or not).",
    input_schema: {
      type: "object",
      properties: { milestone_id: { type: "string" }, done: { type: "boolean" } },
      required: ["milestone_id", "done"],
      additionalProperties: false,
    },
  },
  {
    name: "add_suggestion",
    description: "Add an idea worth exploring (an opportunity, a test, a partner, an angle). Shown under 'Worth exploring'; people can choose to explore it with you. Keep the list short: two to four open at a time.",
    input_schema: {
      type: "object",
      properties: { title: { type: "string" }, detail: { type: "string", description: "One or two sentences on why." } },
      required: ["title", "detail"],
      additionalProperties: false,
    },
  },
  {
    name: "create_task",
    description: "Add a task to the venture's task list.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" },
        detail: { type: "string", description: "What done looks like. Empty string if obvious." },
        owner_label: { type: "string", description: "Who does it, e.g. Project Manager, Research specialist, Fleur, Adam." },
        why: { type: "string", description: "One plain sentence on why this step matters, for someone new to business." },
        minutes: { type: "integer", description: "Rough minutes it takes the person doing it. 0 if unknown." },
      },
      required: ["title", "detail", "owner_label", "why", "minutes"],
      additionalProperties: false,
    },
  },
  {
    name: "update_task",
    description: "Change a task's status.",
    input_schema: {
      type: "object",
      properties: { task_id: { type: "string" }, status: { type: "string", enum: ["todo", "doing", "waiting", "done"] } },
      required: ["task_id", "status"],
      additionalProperties: false,
    },
  },
  {
    name: "revise_task",
    description: "Refine a task after feedback: its title, its brief (what done looks like, in markdown) or who does it. Pass an empty string for anything that stays the same.",
    input_schema: {
      type: "object",
      properties: {
        task_id: { type: "string" },
        title: { type: "string" },
        detail: { type: "string" },
        owner_label: { type: "string" },
        why: { type: "string" },
        minutes: { type: "integer", description: "0 to leave unchanged." },
      },
      required: ["task_id", "title", "detail", "owner_label", "why", "minutes"],
      additionalProperties: false,
    },
  },
  {
    name: "save_deliverable",
    description: "Save a finished piece of work (markdown) the founder can read, print or export.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" },
        kind: { type: "string", enum: ["pitch", "research", "plan", "financials", "brand", "brief", "other"] },
        body: { type: "string", description: "Markdown." },
      },
      required: ["title", "kind", "body"],
      additionalProperties: false,
    },
  },
  {
    name: "propose_action",
    description: "Ask Fleur to approve something that spends money, publishes, contacts an outside party, makes a commitment or changes access.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" },
        detail: { type: "string" },
        est_cost_aud: { type: "number", description: "Estimated cost in AUD; 0 if none." },
        consequences: { type: "string", description: "What approving unlocks and any risk." },
      },
      required: ["title", "detail", "est_cost_aud", "consequences"],
      additionalProperties: false,
    },
  },
  {
    name: "ask_choice",
    description: "Ask one question that people answer with a single tap. Shown as buttons under your message. Use for decisions with 2-4 clear options.",
    input_schema: {
      type: "object",
      properties: {
        question: { type: "string" },
        options: { type: "array", items: { type: "string" }, description: "2 to 4 short options." },
      },
      required: ["question", "options"],
      additionalProperties: false,
    },
  },
  {
    name: "suggest_rename",
    description:
      "Offer to rename the venture once its brand name is decided. Shown as a card with Rename / Keep buttons; nothing changes until Fleur taps Rename. The name shows in the venture switcher, its site header and the Studio home.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "The new venture name, e.g. Parterre." },
        one_liner: { type: "string", description: "A one-sentence description to go with it (max 20 words)." },
        reason: { type: "string", description: "One short sentence on why, e.g. 'You chose Parterre as the brand.'" },
      },
      required: ["name", "one_liner", "reason"],
      additionalProperties: false,
    },
  },
  {
    name: "set_tagline",
    description:
      "Change the venture's tagline (the one-line description shown above its name on every page and in the Studio). Use it only with a line the founder chose or wrote, for example from your ask_choice of tagline options.",
    input_schema: {
      type: "object",
      properties: { tagline: { type: "string", description: "Max 20 words." } },
      required: ["tagline"],
      additionalProperties: false,
    },
  },
  {
    name: "add_visuals",
    description:
      "Show rough visual concepts under your message as small pictures: logo or wordmark directions, monograms, label or packaging layouts, colour palettes, page layouts. Write each as a complete, self-contained SVG (viewBox about 0 0 400 260, no scripts, no external images or fonts; use font-family like Georgia, 'Times New Roman', serif or Helvetica, Arial, sans-serif; use the venture's colours). Keep each sketch simple and clean, under about 4 KB.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string", description: "What the sketches show, e.g. Logo directions." },
        items: {
          type: "array",
          description: "2 to 4 sketches.",
          items: {
            type: "object",
            properties: { label: { type: "string" }, svg: { type: "string" } },
            required: ["label", "svg"],
            additionalProperties: false,
          },
        },
      },
      required: ["title", "items"],
      additionalProperties: false,
    },
  },
  {
    name: "add_checklist",
    description: "Attach a short tick-box list to your message: things people should do, check or confirm. Shown as checkboxes they can tick.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" },
        items: { type: "array", items: { type: "string" }, description: "2 to 7 short items." },
      },
      required: ["title", "items"],
      additionalProperties: false,
    },
  },
  {
    name: "tick_step",
    description: "Tick a pathway step as done (or reopen it).",
    input_schema: {
      type: "object",
      properties: { step_id: { type: "string" }, done: { type: "boolean" } },
      required: ["step_id", "done"],
      additionalProperties: false,
    },
  },
  {
    name: "add_step",
    description: "Add a small step to a part of the pathway, at the end of that part.",
    input_schema: {
      type: "object",
      properties: {
        module_id: { type: "string" },
        title: { type: "string" },
        why: { type: "string", description: "One plain sentence on why it matters." },
        minutes: { type: "integer", description: "Rough minutes; 0 if unknown." },
        owner_label: { type: "string", description: "Who does it." },
      },
      required: ["module_id", "title", "why", "minutes", "owner_label"],
      additionalProperties: false,
    },
  },
  {
    name: "create_checklist",
    description: "Save a printable checklist on the venture's Checklists page (launch day, packing list, supplier visit and so on).",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" },
        note: { type: "string", description: "One line on when to use it; empty string if obvious." },
        items: { type: "array", items: { type: "string" }, description: "3 to 40 short items." },
      },
      required: ["title", "note", "items"],
      additionalProperties: false,
    },
  },
  {
    name: "ask_specialist",
    description: "Give a specialist a tight brief and get their work back. Costs money; use only when it changes the result.",
    input_schema: {
      type: "object",
      properties: {
        specialist: { type: "string", enum: Object.keys(SPECIALISTS) },
        brief: { type: "string" },
      },
      required: ["specialist", "brief"],
      additionalProperties: false,
    },
  },
  {
    name: "ask_designer",
    description:
      "Brief the Graphic designer to make finished artwork, saved to the Design page and Files. mode artwork = print-ready vector files (labels, logos, social graphics, packaging); mode image = realistic pictures and mockups (only if pictures are switched on). Costs about US$0.05 to 0.20; use when people want real artwork, not for rough options (use add_visuals for those).",
    input_schema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["label", "logo", "social", "mockup", "packaging", "other"] },
        mode: { type: "string", enum: ["artwork", "image"] },
        brief: { type: "string", description: "What it is for, the exact words on it, the feel, colours, what to avoid." },
        size: { type: "string", description: "Physical size for print (e.g. 70 x 30 mm) or square / portrait / landscape. Empty if unknown." },
        count: { type: "integer", description: "1 to 4 options." },
        reference_file: { type: "string", description: "Exact name of an uploaded image in Files to start from, or empty." },
      },
      required: ["kind", "mode", "brief", "size", "count", "reference_file"],
      additionalProperties: false,
    },
  },
  {
    name: "suggest_lesson",
    description: "Suggest a de-identified, reusable lesson for the Studio library (Fleur approves it before reuse).",
    input_schema: {
      type: "object",
      properties: { title: { type: "string" }, body: { type: "string" }, source_note: { type: "string", description: "Kind of venture it came from, no private detail." } },
      required: ["title", "body", "source_note"],
      additionalProperties: false,
    },
  },
];

const DRIVE_TOOLS: ToolDef[] = [
  {
    name: "drive_list",
    description: "List what is inside the venture's Google Drive folder, or a folder within it.",
    input_schema: {
      type: "object",
      properties: { folder_id: { type: "string", description: "A folder id inside the venture's folder; empty string for the venture's folder itself." } },
      required: ["folder_id"],
      additionalProperties: false,
    },
  },
  {
    name: "drive_read",
    description: "Read a file in the venture's Drive folder as text (Google Docs as markdown, Sheets as CSV).",
    input_schema: { type: "object", properties: { file_id: { type: "string" } }, required: ["file_id"], additionalProperties: false },
  },
  {
    name: "drive_create_file",
    description: "Create a file in the venture's Drive folder. as='doc' makes a Google Doc from markdown (best for documents people will edit); as='text' saves a plain file (use a .md, .txt or .csv name).",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        content: { type: "string", description: "Markdown for a doc; the file's text otherwise." },
        as: { type: "string", enum: ["doc", "text"] },
        folder_id: { type: "string", description: "A folder inside the venture's folder; empty string for the venture's folder." },
      },
      required: ["name", "content", "as", "folder_id"],
      additionalProperties: false,
    },
  },
  {
    name: "drive_update_file",
    description: "Replace the whole content of a Google Doc (from markdown) or text file in the venture's Drive folder. Read it first and keep what should stay. Drive keeps the earlier version in its history.",
    input_schema: {
      type: "object",
      properties: { file_id: { type: "string" }, content: { type: "string" } },
      required: ["file_id", "content"],
      additionalProperties: false,
    },
  },
  {
    name: "drive_create_folder",
    description: "Create a folder inside the venture's Drive folder (or a folder within it) to keep things tidy.",
    input_schema: {
      type: "object",
      properties: { name: { type: "string" }, parent_id: { type: "string", description: "Empty string for the venture's folder." } },
      required: ["name", "parent_id"],
      additionalProperties: false,
    },
  },
];

export async function getSettings(admin: Admin) {
  const { data } = await admin.from("studio_settings").select("*").eq("id", 1).single();
  return data as {
    monthly_ai_cap_usd: number;
    model_pm: string;
    model_specialist: string;
    model_quick: string;
  };
}

function monthStart() {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}

export async function monthSpend(admin: Admin, ventureId?: string) {
  let q = admin.from("ai_usage").select("cost_usd").gte("created_at", monthStart());
  if (ventureId) q = q.eq("venture_id", ventureId);
  const { data } = await q;
  return (data ?? []).reduce((s, r) => s + Number(r.cost_usd), 0);
}

export function usageRecorder(admin: Admin, ventureId: string | null, purpose: string) {
  return async (u: UsageRecord) => {
    await admin.from("ai_usage").insert({
      venture_id: ventureId,
      provider: u.provider,
      model: u.model,
      purpose,
      input_tokens: u.usage.input,
      output_tokens: u.usage.output,
      cache_read_tokens: u.usage.cacheRead,
      cache_write_tokens: u.usage.cacheWrite,
      cost_usd: u.costUsd,
    });
  };
}

/** Quick tier: turn a raw idea into a working name and one-liner. */
export async function nameIdea(idea: string): Promise<{ name: string; one_liner: string }> {
  const admin = createAdminClient();
  const settings = await getSettings(admin);
  const res = await runAgent({
    modelId: settings.model_quick,
    system: "You name new business ideas for a venture studio. Reply with exactly two lines: line 1 a short working name (max 4 words, no quotes); line 2 a one-sentence description (max 20 words). Australian English.",
    context: "Respond only with the two lines.",
    turns: [{ role: "user", text: idea }],
    effort: "low",
    maxSteps: 1,
    onUsage: usageRecorder(admin, null, "naming"),
  });
  const [name, one_liner] = res.text.split("\n").map((s) => s.trim()).filter(Boolean);
  return { name: name || idea.slice(0, 40), one_liner: one_liner || "" };
}

export async function buildContext(admin: Admin, ventureId: string) {
  const [{ data: v }, { data: tasks }, { data: dels }, { data: appr }, { data: lessons }, { data: sugg }, { data: files }] = await Promise.all([
    admin.from("ventures").select("*").eq("id", ventureId).single(),
    admin.from("tasks").select("id,title,status,owner_label").eq("venture_id", ventureId).neq("status", "done").order("created_at"),
    admin.from("deliverables").select("title,kind,created_at").eq("venture_id", ventureId).order("created_at", { ascending: false }).limit(15),
    admin.from("approvals").select("title,status,est_cost_aud").eq("venture_id", ventureId).order("created_at", { ascending: false }).limit(15),
    admin.from("library_items").select("title,body").eq("approved", true).order("created_at", { ascending: false }).limit(10),
    admin.from("suggestions").select("title,status").eq("venture_id", ventureId).neq("status", "dismissed").limit(10),
    admin.from("venture_files").select("kind,name,url,note,summary,created_at").eq("venture_id", ventureId).order("created_at", { ascending: false }).limit(25),
  ]);
  // Milestones arrive with the guided-home update; before it is run the query simply finds none.
  const { data: miles } = await admin.from("milestones").select("id,stage,title,done").eq("venture_id", ventureId).order("position");
  // The pathway arrives with the pathway update; before it is run these queries find none.
  const [{ data: pmods }, { data: psteps }, { data: humans }] = await Promise.all([
    admin.from("pathway_modules").select("id,title,expert,position").eq("venture_id", ventureId).order("position"),
    admin.from("pathway_steps").select("id,module_id,title,done,owner_label,position").eq("venture_id", ventureId).order("position"),
    admin.from("human_experts").select("role,status").eq("venture_id", ventureId),
  ]);
  const mm = await moneyMarketingContext(admin, ventureId).catch(() => [] as string[]);
  // Decisions and updates from the Studio Inbox; before its update is run this finds none.
  const { data: inbox } = await admin
    .from("studio_posts")
    .select("kind,title,status,answer,answer_note,created_at")
    .eq("venture_id", ventureId)
    .in("kind", ["decision", "update"])
    .order("created_at", { ascending: false })
    .limit(12);
  const playbook = await import("./experts").then((x) => x.playbookFor(admin, ventureId)).catch(() => [] as { expert: string; body: string }[]);
  if (!v) throw new Error("Venture not found");
  let drive: string[] | null = null;
  if (v.drive_folder_id && (await getConnection())) {
    try {
      const items = await outline(v.drive_folder_id);
      drive = [`Folder "${v.drive_folder_name ?? "venture folder"}" id=${v.drive_folder_id}. Use the drive_ tools to read, add and edit files here.`, ...(items.length ? items : ["- (empty)"])];
    } catch {
      drive = ["The venture's Drive folder can't be reached right now; carry on without it."];
    }
  }
  const lines = [
    `# Venture: ${v.name}`,
    v.one_liner ? `Tagline (shown above the name on every page): ${v.one_liner}` : "",
    `Status: ${v.status}. Journey stage: ${v.stage ?? "idea"} (stages: idea, pitch, validate, brand, launch, grow)`,
    `Founder's original idea (her words): ${v.original_idea}`,
    v.headline ? `Current headline: ${v.headline}` : "",
    "",
    "## Open tasks",
    ...(tasks?.length ? tasks.map((t) => `- [${t.status}] ${t.title} (${t.owner_label ?? "unassigned"}) id=${t.id}`) : ["- none"]),
    "",
    `## Milestones for the current stage (${v.stage ?? "idea"})`,
    ...((miles ?? []).filter((m) => m.stage === (v.stage ?? "idea")).length
      ? (miles ?? []).filter((m) => m.stage === (v.stage ?? "idea")).map((m) => `- [${m.done ? "x" : " "}] ${m.title} id=${m.id}`)
      : ["- none yet: set them with set_milestones"]),
    "",
    "## Pathway (the agreed plan, shown down the left of every page)",
    ...(pmods?.length
      ? pmods.flatMap((m) => [
          `- Part: ${m.title}${m.expert ? ` (led by ${m.expert})` : ""} id=${m.id}`,
          ...(psteps ?? []).filter((st) => st.module_id === m.id).map((st) => `  - [${st.done ? "x" : " "}] ${isTeamStep(st) ? "TEAM" : "PERSON"} ${st.title}${st.owner_label ? ` (${st.owner_label})` : ""} id=${st.id}`),
        ])
      : ["- none yet: the founder can answer the pathway questions to set one"]),
    ...(humans?.length ? [`Human professionals suggested: ${humans.map((h) => `${h.role} (${h.status})`).join(", ")}`] : []),
    "",
    "## Deliverables so far",
    ...(dels?.length ? dels.map((d) => `- ${d.title} (${d.kind})`) : ["- none"]),
    "",
    "## Approvals",
    ...(appr?.length ? appr.map((a) => `- ${a.title}: ${a.status}${a.est_cost_aud ? `, A$${a.est_cost_aud}` : ""}`) : ["- none"]),
    "",
    "## Studio Inbox for this venture (decisions Fleur answered or has waiting, and team updates; newest first)",
    ...(inbox?.length
      ? inbox.map((p) =>
          p.kind === "decision"
            ? `- Decision "${p.title}": ${p.status === "answered" ? `Fleur answered "${p.answer}"${p.answer_note ? ` (${p.answer_note})` : ""}` : p.status === "open" ? "waiting on Fleur" : "withdrawn"}`
            : `- Update: ${p.title}`,
        )
      : ["- none"]),
    "",
    "## Files and reference links people added (newest first)",
    ...(files?.length
      ? files.map((f) =>
          f.kind === "link"
            ? `- Link: ${f.name} <${f.url}>${f.note ? ` (note: ${f.note})` : ""}`
            : `- File: ${f.name}${f.note ? ` (note: ${f.note})` : ""}${f.summary ? `\n  What it contains: ${f.summary.replace(/\n+/g, " ")}` : " (still being read)"}`,
        )
      : ["- none"]),
    "",
    ...(drive ? ["## Google Drive folder", ...drive, ""] : []),
    ...mm,
    "## Worth exploring (open suggestions)",
    ...(sugg?.length ? sugg.map((g) => `- [${g.status}] ${g.title}`) : ["- none"]),
    "",
    "## Studio playbooks (guidance Fleur settled on with each expert; follow it for this venture)",
    ...(playbook.length ? playbook.map((n) => `- ${n.expert}: ${n.body}`) : ["- none yet"]),
    "",
    "## Studio library (approved, de-identified lessons from other ventures; check their assumptions still apply)",
    ...(lessons?.length ? lessons.map((l) => `- ${l.title}: ${l.body}`) : ["- none yet"]),
  ];
  return { venture: v, hasDrive: Boolean(drive && v.drive_folder_id), context: lines.filter((l) => l !== undefined).join("\n") };
}

async function loadTurns(admin: Admin, ventureId: string, taskId?: string): Promise<Turn[]> {
  let q = admin
    .from("messages")
    .select("id,parent_id,author_type,agent_name,body,blocks,responses,created_at,profiles:author_id(full_name,email)")
    .eq("venture_id", ventureId);
  q = taskId ? q.eq("task_id", taskId) : q.is("task_id", null);
  let { data, error } = await q.order("created_at", { ascending: false }).limit(40);
  if (error && !taskId) {
    // Before the step-discussion update is run in the database there is no task_id column.
    ({ data, error } = await admin
      .from("messages")
      .select("id,parent_id,author_type,agent_name,body,blocks,responses,created_at,profiles:author_id(full_name,email)")
      .eq("venture_id", ventureId)
      .order("created_at", { ascending: false })
      .limit(40));
  }
  const rows = (data ?? []).reverse();
  const byId = new Map(rows.map((m) => [m.id, m]));
  const turns: Turn[] = [];
  for (const m of rows) {
    const role: Turn["role"] = m.author_type === "user" ? "user" : "assistant";
    const who =
      m.author_type === "user"
        ? ((m.profiles as { full_name?: string; email?: string } | null)?.full_name ??
          (m.profiles as { email?: string } | null)?.email ??
          "Founder")
        : null;
    const parent = m.parent_id ? byId.get(m.parent_id) : null;
    const threadNote = m.parent_id ? ` (replying in the thread under "${String(parent?.body ?? "an earlier message").slice(0, 80)}…")` : "";
    const extras = parseBlocks(m.blocks).length ? `\n${describeBlocks(parseBlocks(m.blocks), (m.responses ?? {}) as Responses)}` : "";
    const text = (who ? `${who}${threadNote}: ${m.body}` : m.body) + extras;
    const last = turns[turns.length - 1];
    if (last && last.role === role) last.text += `\n\n${text}`;
    else turns.push({ role, text });
  }
  while (turns.length && turns[0].role !== "user") turns.shift();
  return turns;
}

/**
 * Run the Project Manager for one venture. Called after a new idea is captured or
 * someone posts in the conversation. Runs on the server; the person can close the app.
 */
export async function runProjectManager(
  ventureId: string,
  opts: { newVenture?: boolean; taskId?: string; /** The team carrying on with its own pathway steps. */ carryOn?: number; /** A light check that the site matches the latest direction. */ align?: boolean } = {},
) {
  let ticked = 0;
  const admin = createAdminClient();
  const settings = await getSettings(admin);
  const log = (action: string) => admin.from("activity").insert({ venture_id: ventureId, actor_label: "Project Manager", action });

  const [ventureSpend, studioSpend] = await Promise.all([monthSpend(admin, ventureId), monthSpend(admin)]);
  const { data: vrow } = await admin.from("ventures").select("monthly_ai_cap_usd,status").eq("id", ventureId).single();
  if (!vrow) return;
  if (vrow.status === "paused" || vrow.status === "archived") return;
  if (ventureSpend >= Number(vrow.monthly_ai_cap_usd) || studioSpend >= Number(settings.monthly_ai_cap_usd)) {
    await admin.from("messages").insert({
      venture_id: ventureId,
      author_type: "system",
      ...(opts.taskId ? { task_id: opts.taskId } : {}),
      body: `Work paused: this month's AI budget is used up (venture US$${ventureSpend.toFixed(2)} of US$${vrow.monthly_ai_cap_usd}; Studio US$${studioSpend.toFixed(2)} of US$${settings.monthly_ai_cap_usd}). Fleur can raise the cap in Settings.`,
    });
    return;
  }

  await admin.from("ventures").update({ pm_busy: true }).eq("id", ventureId);
  try {
    const built = await buildContext(admin, ventureId);
    const venture = built.venture;
    const driveRoot: string | null = built.hasDrive ? venture.drive_folder_id : null;
    let context = built.context;
    let turns = await loadTurns(admin, ventureId, opts.taskId);
    if (opts.taskId) {
      const { data: t } = await admin.from("tasks").select("id,title,detail,status,owner_label").eq("id", opts.taskId).eq("venture_id", ventureId).maybeSingle();
      if (!t) return;
      context += `\n\n## You are replying in the discussion on one task\nTask: ${t.title} (id=${t.id})\nStatus: ${t.status}. Who: ${t.owner_label ?? "unassigned"}\nBrief: ${t.detail || "(none yet)"}`;
    }
    if (opts.newVenture) {
      turns = [
        {
          role: "user",
          text: `Fleur has added a new idea: "${venture.original_idea}". If she attached files (see "Files and reference links"), treat them as part of her brief and work from them closely. Write a one-page pitch as a deliverable (kind "pitch"): the opportunity, who it is for, how it makes money, the strongest case against, rough costs to test it in AUD, the first three steps, and what you need from Fleur. Set the stage to "pitch" and set its milestones, add the first three steps as tasks (each with a plain why and rough minutes) (the first one "doing"), set the headline and note, add one or two suggestions worth exploring, and reply briefly. Do not propose spending yet unless it is essential.`,
        },
      ];
    }
    if (opts.align) {
      const text =
        "(Studio) Light alignment check. Compare the venture's name, tagline, headline and note, milestones, suggestions and open pathway steps with the latest decisions and direction in the conversation and documents. Fix what you can yourself. If the tagline no longer fits, offer three or four better ones with ask_choice. If everything already fits, change nothing and reply in one short sentence saying so.";
      const last = turns[turns.length - 1];
      if (last?.role === "user") last.text += `\n\n${text}`;
      else turns.push({ role: "user", text });
    }
    if (opts.carryOn) {
      const text = "(Studio) Carry on with the next open TEAM steps on the pathway, in order: do the work, save it, tick each step. Stop at anything that needs a person. Reply in one or two sentences with what the team did and what is next.";
      const last = turns[turns.length - 1];
      if (last?.role === "user") last.text += `\n\n${text}`;
      else turns.push({ role: "user", text });
    }
    if (!turns.length) return;

    const onUsage = usageRecorder(admin, ventureId, "project-manager");
    const blocks: Block[] = [];
    const savedDocs: { id: string; title: string }[] = [];

    const execute = async (name: string, input: Record<string, unknown>): Promise<string> => {
      const s = (k: string) => String(input[k] ?? "");
      switch (name) {
        case "set_headline":
          await admin
            .from("ventures")
            .update({ headline: s("headline"), pm_note: s("note") || null, updated_at: new Date().toISOString() })
            .eq("id", ventureId);
          return "Headline and note set.";
        case "set_stage":
          await admin.from("ventures").update({ stage: s("stage"), updated_at: new Date().toISOString() }).eq("id", ventureId);
          await log(`Moved to the ${s("stage")} stage`);
          return "Stage set.";
        case "set_milestones": {
          const stage = s("stage");
          const items = (Array.isArray(input.items) ? input.items : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 8);
          const { data: old, error } = await admin.from("milestones").select("id,title,done").eq("venture_id", ventureId).eq("stage", stage);
          if (error) return "Milestones are not available yet; carry on without them.";
          const kept = new Map((old ?? []).map((m) => [m.title.toLowerCase(), m.done]));
          await admin.from("milestones").delete().eq("venture_id", ventureId).eq("stage", stage);
          if (items.length)
            await admin.from("milestones").insert(
              items.map((title, position) => ({ venture_id: ventureId, stage, title, position, done: kept.get(title.toLowerCase()) ?? false })),
            );
          return "Milestones set.";
        }
        case "tick_milestone": {
          const { error } = await admin
            .from("milestones")
            .update({ done: input.done === true, updated_at: new Date().toISOString() })
            .eq("id", s("milestone_id"))
            .eq("venture_id", ventureId);
          return error ? "Could not tick that milestone." : "Milestone updated.";
        }
        case "tick_step": {
          const done = input.done === true;
          const { data, error } = await admin
            .from("pathway_steps")
            .update({ done, done_at: done ? new Date().toISOString() : null })
            .eq("id", s("step_id"))
            .eq("venture_id", ventureId)
            .select("title")
            .maybeSingle();
          if (error || !data) return "Could not find that step.";
          if (done) ticked++;
          await log(`${done ? "Ticked" : "Reopened"}: ${data.title}`);
          return "Step updated.";
        }
        case "add_step": {
          const { data: mod } = await admin.from("pathway_modules").select("id").eq("id", s("module_id")).eq("venture_id", ventureId).maybeSingle();
          if (!mod) return "Could not find that part of the pathway.";
          const { count } = await admin.from("pathway_steps").select("id", { count: "exact", head: true }).eq("module_id", mod.id);
          await admin.from("pathway_steps").insert({
            module_id: mod.id,
            venture_id: ventureId,
            title: s("title").slice(0, 160),
            why: s("why") || null,
            minutes: Number(input.minutes) > 0 ? Math.round(Number(input.minutes)) : null,
            owner_label: s("owner_label") || null,
            position: count ?? 0,
          });
          return "Step added.";
        }
        case "create_checklist": {
          const items = (Array.isArray(input.items) ? input.items : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 60);
          if (!items.length) return "Give at least one item.";
          const { data, error } = await admin
            .from("checklists")
            .insert({ venture_id: ventureId, title: s("title").slice(0, 120), note: s("note") || null, items: items.map((text) => ({ text, done: false })) })
            .select("id")
            .single();
          if (error) return "Checklists are not available yet; use add_checklist under your message instead.";
          await log(`Saved the checklist "${s("title")}"`);
          return `Checklist saved id=${data.id}. It is on the venture's Checklists page.`;
        }
        case "add_suggestion":
          await admin.from("suggestions").insert({ venture_id: ventureId, title: s("title"), detail: s("detail") || null });
          return "Suggestion added.";
        case "create_task": {
          const row = { venture_id: ventureId, title: s("title"), detail: s("detail") || null, owner_label: s("owner_label") };
          const extra = { why: s("why").trim() || null, minutes: Number(input.minutes) > 0 ? Math.round(Number(input.minutes)) : null };
          let { data, error } = await admin.from("tasks").insert({ ...row, ...extra }).select("id").single();
          // Before the guided-home update is run there are no why/minutes columns.
          if (error) ({ data } = await admin.from("tasks").insert(row).select("id").single());
          return `Task created id=${data?.id}`;
        }
        case "update_task":
          await admin
            .from("tasks")
            .update({ status: s("status"), updated_at: new Date().toISOString() })
            .eq("id", s("task_id"))
            .eq("venture_id", ventureId);
          return "Task updated.";
        case "revise_task": {
          const patch: Record<string, string> = { updated_at: new Date().toISOString() };
          for (const k of ["title", "detail", "owner_label"]) if (s(k).trim()) patch[k] = s(k).trim();
          const extra: Record<string, string | number> = {};
          if (s("why").trim()) extra.why = s("why").trim();
          if (Number(input.minutes) > 0) extra.minutes = Math.round(Number(input.minutes));
          const { error } = await admin.from("tasks").update({ ...patch, ...extra }).eq("id", s("task_id")).eq("venture_id", ventureId);
          if (error) await admin.from("tasks").update(patch).eq("id", s("task_id")).eq("venture_id", ventureId);
          return "Task revised.";
        }
        case "save_deliverable": {
          const { data } = await admin
            .from("deliverables")
            .insert({ venture_id: ventureId, title: s("title"), kind: s("kind"), body: s("body") })
            .select("id")
            .single();
          await log(`Saved deliverable: ${s("title")}`);
          if (data?.id) savedDocs.push({ id: data.id, title: s("title") });
          return `Deliverable saved id=${data?.id}`;
        }
        case "propose_action":
          await admin.from("approvals").insert({
            venture_id: ventureId,
            title: s("title"),
            detail: s("detail"),
            est_cost_aud: Number(input.est_cost_aud) || 0,
            consequences: s("consequences"),
            proposed_by_type: "pm",
          });
          await log(`Proposed for approval: ${s("title")}`);
          return "Proposal is waiting in Fleur's approvals queue. Do not treat it as done.";
        case "ask_specialist": {
          const key = s("specialist") as keyof typeof SPECIALISTS;
          const persona = SPECIALISTS[key];
          if (!persona) return "Unknown specialist.";
          const r = await runAgent({
            modelId: settings.model_specialist,
            system: `You are the ${persona} You work for a venture studio's Project Manager. You are an AI. Deliver the work asked for, concisely, in markdown. Separate evidence from assumption. Australian context, AUD.`,
            context,
            turns: [{ role: "user", text: s("brief") }],
            effort: "medium",
            maxSteps: 1,
            onUsage: usageRecorder(admin, ventureId, `specialist:${key}`),
          });
          await log(`Consulted ${key} specialist`);
          return r.refused ? "The specialist declined this brief." : r.text || "(no output)";
        }
        case "ask_designer": {
          if (!s("brief").trim()) return "Give the designer a brief.";
          const mode = s("mode") === "image" && process.env.OPENAI_API_KEY ? "image" : "artwork";
          let ref: string | null = null;
          if (s("reference_file").trim()) {
            const { data: rf } = await admin.from("venture_files").select("id").eq("venture_id", ventureId).eq("name", s("reference_file").trim()).order("created_at", { ascending: false }).limit(1).maybeSingle();
            ref = rf?.id ?? null;
          }
          try {
            const id = await createDesign(admin, ventureId, { kind: s("kind"), mode, brief: s("brief"), size_note: s("size"), count: Number(input.count ?? 3), reference_file_id: ref }, { id: null, type: "pm" });
            await log(`Briefed the Graphic designer: ${s("brief").slice(0, 80)}`);
            const r = await runDesign(id);
            return `${mode !== s("mode") ? "Pictures aren't switched on, so the designer made print-ready artwork instead. " : ""}${r.summary} The designer has posted them in the conversation; don't repeat the pictures.`;
          } catch {
            return "The Design page isn't set up yet (it needs the update-14 database update). Use add_visuals for rough concepts meanwhile.";
          }
        }
        case "ask_choice": {
          const options = (Array.isArray(input.options) ? input.options : []).map(String).filter(Boolean).slice(0, 4);
          if (options.length < 2) return "Give 2 to 4 options.";
          blocks.push({ id: crypto.randomUUID().slice(0, 8), type: "choice", question: s("question"), options });
          return "Question added under your message.";
        }
        case "set_tagline": {
          const t = s("tagline").trim().slice(0, 200);
          if (!t) return "Give the tagline.";
          await admin.from("ventures").update({ one_liner: t, updated_at: new Date().toISOString() }).eq("id", ventureId);
          await log(`Changed the tagline to "${t}"`);
          return "Tagline updated.";
        }
        case "suggest_rename": {
          if (!s("name").trim()) return "Give the new name.";
          blocks.push({ id: crypto.randomUUID().slice(0, 8), type: "rename", name: s("name").trim().slice(0, 60), one_liner: s("one_liner").trim().slice(0, 200), reason: s("reason").trim().slice(0, 200) });
          return "Rename offer shown under your message. It takes effect only if Fleur taps Rename.";
        }
        case "add_visuals": {
          const raw = Array.isArray(input.items) ? (input.items as { label?: unknown; svg?: unknown }[]) : [];
          const items = raw
            .slice(0, 4)
            .map((i) => ({ label: String(i.label ?? "").slice(0, 80), svg: cleanSvg(String(i.svg ?? "")) }))
            .filter((i): i is { label: string; svg: string } => !!i.label && !!i.svg);
          if (!items.length) return "None of the sketches were valid SVG. Send complete <svg>…</svg> markup.";
          blocks.push({ id: crypto.randomUUID().slice(0, 8), type: "visuals", title: s("title"), items });
          return `${items.length} sketch${items.length === 1 ? "" : "es"} shown under your message.`;
        }
        case "add_checklist": {
          const items = (Array.isArray(input.items) ? input.items : []).map(String).filter(Boolean).slice(0, 7);
          if (!items.length) return "Give at least one item.";
          blocks.push({ id: crypto.randomUUID().slice(0, 8), type: "checklist", title: s("title"), items });
          return "Checklist added under your message.";
        }
        case "drive_list":
        case "drive_read":
        case "drive_create_file":
        case "drive_update_file":
        case "drive_create_folder": {
          if (!driveRoot) return "This venture has no Google Drive folder.";
          try {
            if (name === "drive_list") {
              // A folder outside the venture's folder is refused before anything is listed.
              if (s("folder_id") && s("folder_id") !== driveRoot) await assertInside(s("folder_id"), driveRoot);
              const items = await listChildren(s("folder_id") || driveRoot);
              return items.length ? items.map((i) => `- ${kindLabel(i.mimeType)}: ${i.name} id=${i.id}`).join("\n") : "(empty)";
            }
            if (name === "drive_read") {
              const { item, text } = await readText(s("file_id"), driveRoot);
              return `# ${item.name}\n\n${text}`;
            }
            if (name === "drive_create_file") {
              const f = await createFile(driveRoot, { name: s("name"), content: s("content"), as: s("as") === "text" ? "text" : "doc", folderId: s("folder_id") || undefined });
              await log(`Created "${f.name}" in Google Drive`);
              return `Created "${f.name}" id=${f.id} ${f.webViewLink ?? ""}`;
            }
            if (name === "drive_update_file") {
              const f = await updateFile(s("file_id"), driveRoot, s("content"));
              await log(`Updated "${f.name}" in Google Drive`);
              return `Updated "${f.name}".`;
            }
            const parent = s("parent_id") || driveRoot;
            if (parent !== driveRoot) await assertInside(parent, driveRoot);
            const f = await createFolder(s("name"), parent);
            await log(`Created the folder "${f.name}" in Google Drive`);
            return `Folder created id=${f.id}`;
          } catch (e) {
            return `Drive: ${(e as Error).message}`;
          }
        }
        case "update_money":
        case "update_marketing": {
          const r = await runMoneyMarketingTool(admin, ventureId, name, input);
          if (/^(Money|Marketing):/.test(r)) await log(r.replace(/\.$/, ""));
          return r;
        }
        case "suggest_lesson":
          await admin.from("library_items").insert({ title: s("title"), body: s("body"), source_note: s("source_note"), approved: false });
          return "Lesson suggested for the Studio library.";
        default:
          return `Unknown tool ${name}`;
      }
    };

    const result = await runAgent({
      modelId: settings.model_pm,
      system: PM_SYSTEM,
      context,
      turns,
      tools: [...TOOLS, ...MONEY_MARKETING_TOOLS, ...(driveRoot ? DRIVE_TOOLS : [])],
      execute,
      effort: "medium",
      maxSteps: 10,
      onUsage,
    });

    const body = result.refused
      ? "I couldn't help with that request. Could you rephrase it or tell me more about what you need?"
      : result.text || "Done. The details are in the tasks and deliverables.";
    await admin
      .from("messages")
      .insert({
        venture_id: ventureId,
        ...(opts.taskId ? { task_id: opts.taskId } : {}),
        author_type: "pm",
        agent_name: "Project Manager",
        body,
        blocks: savedDocs.length ? [...blocks, { id: crypto.randomUUID().slice(0, 8), type: "docs", items: savedDocs }] : blocks,
      });
    if (opts.newVenture) await admin.from("ventures").update({ status: "active" }).eq("id", ventureId);
  } catch (e) {
    await admin.from("messages").insert({
      venture_id: ventureId,
      author_type: "system",
      ...(opts.taskId ? { task_id: opts.taskId } : {}),
      body: "Your Project Manager couldn't finish that reply. Nothing you sent was lost. Send your message again in a minute, or reply here, and it will pick up from where it stopped.",
    });
    console.error("Project Manager run failed", ventureId, e);
  } finally {
    await admin.from("ventures").update({ pm_busy: false }).eq("id", ventureId);
  }
  // Keep the conversation summary on PM chats current (quick model, a fraction of a cent).
  if (!opts.taskId) await import("./digest").then((d) => d.refreshDigest(ventureId)).catch(() => undefined);

  // The team keeps going on its own steps: up to two more rounds while it is making progress.
  // Each round stays inside the venture's AI budget, which is checked at the start of every run.
  if (!opts.taskId && ticked > 0 && (opts.carryOn ?? 0) < 2) {
    const { data: open } = await admin.from("pathway_steps").select("owner_label").eq("venture_id", ventureId).eq("done", false);
    if ((open ?? []).some(isTeamStep)) await import("./carry-on").then((c) => c.scheduleCarryOn(ventureId, (opts.carryOn ?? 0) + 1));
  }
}
