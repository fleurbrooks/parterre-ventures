import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { ToolDef } from "./llm";
import { TEMPLATES, aud, cleanDrivers, horizonFor, project, totals, type Item, type Template } from "@/lib/money";
import { CHANNELS, brisbaneDate, brisbaneTime, fromBrisbane } from "@/lib/marketing";

type Admin = ReturnType<typeof createAdminClient>;

/** How the PM works with the Money and Marketing spaces. Added to its instructions. */
export const MONEY_MARKETING_GUIDE = `- Every venture has a Money tab (costs, income, a projection with scenarios and payback) and a Marketing tab (brand kit, marketing plan, a calendar of posts and a log). Keep both current with update_money and update_marketing whenever your work produces numbers, costs, brand decisions, plans or post ideas, and tell people what you put there. You only add costs as "planned"; people mark them paid, and spending still goes through propose_action. Draft posts in the brand voice as ideas or drafts with dates and times (Brisbane); people review them, mark them ready and post them. Use the log's results to suggest what to do more or less of.`;

const POST_ITEM = {
  type: "object",
  properties: {
    id: { type: "string", description: "Only when changing an existing post." },
    title: { type: "string" },
    channel: { type: "string", enum: [...CHANNELS] },
    date: { type: "string", description: "YYYY-MM-DD in Brisbane; empty for an idea with no day." },
    time: { type: "string", description: "HH:MM, 24-hour, Brisbane." },
    caption: { type: "string" },
    visual_note: { type: "string", description: "What the image or video should show." },
    status: { type: "string", enum: ["idea", "draft"] },
  },
};

export const MONEY_MARKETING_TOOLS: ToolDef[] = [
  {
    name: "update_money",
    description:
      "Update the venture's Money tab: how it makes money (template), the projection drivers, the 90-day budget, and add or correct planned costs and income (AUD). Only give the parts you are changing.",
    input_schema: {
      type: "object",
      properties: {
        template: { type: "string", enum: TEMPLATES.map((t) => t.key) },
        drivers: {
          type: "object",
          description: "price, unit_cost (per sale), units (sales in the first selling month), growth_pct (monthly), other_monthly (running costs not listed as items), start_month (months before the first sale).",
          properties: { price: { type: "number" }, unit_cost: { type: "number" }, units: { type: "number" }, growth_pct: { type: "number" }, other_monthly: { type: "number" }, start_month: { type: "number" } },
        },
        budget_aud: { type: "number" },
        add_items: {
          type: "array",
          items: {
            type: "object",
            properties: { title: { type: "string" }, kind: { type: "string", enum: ["one_off", "monthly", "income"] }, amount_aud: { type: "number" }, category: { type: "string" }, note: { type: "string" } },
            required: ["title", "kind", "amount_aud"],
          },
        },
        update_items: {
          type: "array",
          description: "Correct planned items by id (amount, title or note).",
          items: { type: "object", properties: { id: { type: "string" }, title: { type: "string" }, amount_aud: { type: "number" }, note: { type: "string" } }, required: ["id"] },
        },
      },
      required: [],
      additionalProperties: false,
    },
  },
  {
    name: "update_marketing",
    description: "Update the venture's Marketing tab: brand kit, marketing plan, posts on the calendar (add or change), and results in the log. Only give the parts you are changing.",
    input_schema: {
      type: "object",
      properties: {
        brand: {
          type: "object",
          properties: {
            tagline: { type: "string" },
            colours: { type: "array", items: { type: "object", properties: { hex: { type: "string" }, name: { type: "string" } }, required: ["hex"] } },
            heading_font: { type: "string" },
            body_font: { type: "string" },
            voice: { type: "string" },
            audience: { type: "string" },
            avoid: { type: "string" },
          },
        },
        plan: {
          type: "object",
          properties: {
            goal: { type: "string" },
            audiences: { type: "string" },
            channels: { type: "array", items: { type: "string", enum: [...CHANNELS] } },
            messages: { type: "string" },
            campaigns: {
              type: "array",
              items: { type: "object", properties: { name: { type: "string" }, starts: { type: "string" }, ends: { type: "string" }, goal: { type: "string" } }, required: ["name"] },
            },
          },
        },
        posts: { type: "array", items: POST_ITEM },
        log_results: { type: "array", items: { type: "object", properties: { id: { type: "string" }, result: { type: "string" } }, required: ["id", "result"] } },
      },
      required: [],
      additionalProperties: false,
    },
  },
];

const txt = (v: unknown, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : undefined);
const defined = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

export async function runMoneyMarketingTool(admin: Admin, ventureId: string, name: string, input: Record<string, unknown>): Promise<string> {
  const now = new Date().toISOString();
  const done: string[] = [];
  if (name === "update_money") {
    if (input.template || input.drivers || input.budget_aud !== undefined) {
      const { data: cur } = await admin.from("finance_models").select("template,drivers,budget_aud").eq("venture_id", ventureId).maybeSingle();
      const tKey = (TEMPLATES.some((t) => t.key === input.template) ? input.template : (cur?.template ?? "product")) as Template;
      const drivers = cleanDrivers({ ...((cur?.drivers as object) ?? {}), ...((input.drivers as object) ?? {}) }, tKey);
      const { error } = await admin
        .from("finance_models")
        .upsert({ venture_id: ventureId, template: tKey, drivers, budget_aud: num(input.budget_aud) ?? cur?.budget_aud ?? null, updated_at: now });
      if (error) return "Money isn't switched on yet (its database update hasn't been run). Carry on without it.";
      done.push("projection updated");
    }
    const adds = (Array.isArray(input.add_items) ? input.add_items : []).slice(0, 30) as Record<string, unknown>[];
    if (adds.length) {
      const rows = adds
        .filter((a) => txt(a.title))
        .map((a) => ({
          venture_id: ventureId,
          title: txt(a.title, 200)!,
          kind: ["one_off", "monthly", "income"].includes(String(a.kind)) ? String(a.kind) : "one_off",
          amount_aud: num(a.amount_aud) ?? 0,
          category: txt(a.category, 60) ?? null,
          note: txt(a.note) ?? null,
          status: "planned",
          added_by_type: "pm",
        }));
      const { error } = await admin.from("finance_items").insert(rows);
      if (error) return "Money isn't switched on yet (its database update hasn't been run). Carry on without it.";
      done.push(`${rows.length} item${rows.length === 1 ? "" : "s"} added as planned`);
    }
    for (const u of ((Array.isArray(input.update_items) ? input.update_items : []) as Record<string, unknown>[]).slice(0, 30)) {
      // Only planned items: anything agreed or paid is the founder's to change.
      await admin
        .from("finance_items")
        .update(defined({ title: txt(u.title, 200), amount_aud: num(u.amount_aud), note: txt(u.note), updated_at: now }))
        .eq("id", String(u.id))
        .eq("venture_id", ventureId)
        .eq("status", "planned");
      done.push("item corrected");
    }
    return done.length ? `Money: ${done.join(", ")}.` : "Nothing to change.";
  }

  if (name === "update_marketing") {
    const brand = input.brand as Record<string, unknown> | undefined;
    if (brand) {
      const colours = Array.isArray(brand.colours)
        ? (brand.colours as { hex?: string; name?: string }[]).filter((c) => /^#[0-9a-f]{6}$/i.test(String(c.hex))).slice(0, 6).map((c) => ({ hex: String(c.hex), name: txt(c.name, 40) ?? "" }))
        : undefined;
      const { error } = await admin.from("brand_kits").upsert(
        defined({
          venture_id: ventureId,
          tagline: txt(brand.tagline, 200),
          colours,
          heading_font: txt(brand.heading_font, 60),
          body_font: txt(brand.body_font, 60),
          voice: txt(brand.voice),
          audience: txt(brand.audience),
          avoid: txt(brand.avoid),
          updated_at: now,
        }),
      );
      if (error) return "Marketing isn't switched on yet (its database update hasn't been run). Carry on without it.";
      done.push("brand kit updated");
    }
    const plan = input.plan as Record<string, unknown> | undefined;
    if (plan) {
      await admin.from("marketing_plans").upsert(
        defined({
          venture_id: ventureId,
          goal: txt(plan.goal),
          audiences: txt(plan.audiences),
          channels: Array.isArray(plan.channels) ? (plan.channels as string[]).filter((c) => (CHANNELS as readonly string[]).includes(c)) : undefined,
          messages: txt(plan.messages, 4000),
          campaigns: Array.isArray(plan.campaigns)
            ? (plan.campaigns as Record<string, unknown>[]).filter((c) => txt(c.name)).slice(0, 12).map((c) => defined({ name: txt(c.name, 120), starts: txt(c.starts, 10), ends: txt(c.ends, 10), goal: txt(c.goal, 300) }))
            : undefined,
          updated_at: now,
        }),
      );
      done.push("plan updated");
    }
    let added = 0,
      changed = 0;
    for (const p of ((Array.isArray(input.posts) ? input.posts : []) as Record<string, unknown>[]).slice(0, 30)) {
      const date = txt(p.date, 10);
      const fields = defined({
        title: txt(p.title, 200),
        channel: (CHANNELS as readonly string[]).includes(String(p.channel)) ? String(p.channel) : undefined,
        caption: txt(p.caption, 5000),
        visual_note: txt(p.visual_note, 1000),
        status: p.status === "idea" || p.status === "draft" ? p.status : undefined,
        scheduled_for: date === undefined ? undefined : date ? fromBrisbane(date, txt(p.time, 5)) : null,
      });
      if (p.id) {
        // Posts people have marked ready or posted are theirs; only words and timing of ideas and drafts change here.
        const { data } = await admin.from("posts").update({ ...fields, updated_at: now }).eq("id", String(p.id)).eq("venture_id", ventureId).in("status", ["idea", "draft"]).select("id");
        if (data?.length) changed++;
      } else if (fields.title) {
        const { error } = await admin.from("posts").insert({ venture_id: ventureId, status: "draft", ...fields, added_by_type: "pm" });
        if (error) return "Marketing isn't switched on yet (its database update hasn't been run). Carry on without it.";
        added++;
      }
    }
    if (added) done.push(`${added} post${added === 1 ? "" : "s"} added`);
    if (changed) done.push(`${changed} post${changed === 1 ? "" : "s"} changed`);
    for (const l of ((Array.isArray(input.log_results) ? input.log_results : []) as Record<string, unknown>[]).slice(0, 20)) {
      await admin.from("marketing_log").update({ result: txt(l.result, 1000) ?? null }).eq("id", String(l.id)).eq("venture_id", ventureId);
      done.push("log result saved");
    }
    return done.length ? `Marketing: ${done.join(", ")}.` : "Nothing to change.";
  }
  return `Unknown tool ${name}`;
}

/** What the PM sees of Money and Marketing. Empty before the database update is run. */
export async function moneyMarketingContext(admin: Admin, ventureId: string): Promise<string[]> {
  const [itemsRes, modelRes, kitRes, planRes, postsRes, logRes] = await Promise.all([
    admin.from("finance_items").select("*").eq("venture_id", ventureId).order("created_at").limit(60),
    admin.from("finance_models").select("*").eq("venture_id", ventureId).maybeSingle(),
    admin.from("brand_kits").select("*").eq("venture_id", ventureId).maybeSingle(),
    admin.from("marketing_plans").select("*").eq("venture_id", ventureId).maybeSingle(),
    admin.from("posts").select("id,title,channel,status,scheduled_for").eq("venture_id", ventureId).or(`scheduled_for.is.null,scheduled_for.gte.${new Date(Date.now() - 7 * 864e5).toISOString()}`).order("scheduled_for", { nullsFirst: true }).limit(30),
    admin.from("marketing_log").select("id,happened_on,title,channel,result").eq("venture_id", ventureId).order("happened_on", { ascending: false }).limit(8),
  ]);
  if (itemsRes.error) return [];
  const items = (itemsRes.data ?? []) as Item[];
  const m = modelRes.data as { template: Template; drivers: unknown; budget_aud: number | null } | null;
  const t = totals(items);
  const lines = ["## Money (the Money tab, AUD)"];
  if (m) {
    const d = cleanDrivers(m.drivers, m.template);
    lines.push(`Kind: ${m.template}. Drivers: ${JSON.stringify(d)}${m.budget_aud ? `. 90-day budget ${aud(Number(m.budget_aud))}` : ""}`);
    if (m.template !== "spend") {
      const p = project(d, "expected", t.upfront, t.monthly, t.incomeAll, horizonFor(m.template));
      lines.push(`Expected: year-one profit ${aud(p.yearOne)}, payback ${p.payback === null ? `not within ${horizonFor(m.template)} months` : `month ${p.payback}`}, most cash needed ${aud(Math.min(0, p.lowest))}, margin ${Math.round(p.margin * 100)}%.`);
    }
  } else lines.push("No projection yet.");
  lines.push(`Spent ${aud(t.spent)}, still to spend ${aud(t.toSpend)}, listed monthly costs ${aud(t.monthly)}.`);
  for (const i of items) lines.push(`- [${i.status}] ${i.title}: ${aud(Number(i.amount_aud), true)} ${i.kind === "monthly" ? "a month" : i.kind === "income" ? "income" : "one-off"} id=${i.id}`);

  lines.push("", "## Marketing (the Marketing tab)");
  const kit = kitRes.data as Record<string, unknown> | null;
  lines.push(kit ? `Brand kit: tagline "${kit.tagline ?? ""}", voice "${kit.voice ?? ""}", audience "${kit.audience ?? ""}", avoid "${kit.avoid ?? ""}", colours ${JSON.stringify(kit.colours ?? [])}, fonts ${kit.heading_font ?? "-"} / ${kit.body_font ?? "-"}` : "Brand kit: not set yet.");
  const plan = planRes.data as Record<string, unknown> | null;
  lines.push(plan ? `Plan: goal "${plan.goal ?? ""}", audiences "${plan.audiences ?? ""}", channels ${JSON.stringify(plan.channels ?? [])}, campaigns ${JSON.stringify(plan.campaigns ?? [])}` : "Plan: not written yet.");
  const posts = postsRes.data ?? [];
  lines.push(`Posts (from last week on, and undated ideas): ${posts.length ? "" : "none"}`);
  for (const p of posts) lines.push(`- [${p.status}] ${p.title} (${p.channel}) ${p.scheduled_for ? `${brisbaneDate(p.scheduled_for)} ${brisbaneTime(p.scheduled_for)}` : "no day"} id=${p.id}`);
  const log = logRes.data ?? [];
  if (log.length) {
    lines.push("Log (latest):");
    for (const l of log) lines.push(`- ${l.happened_on} ${l.title}${l.channel ? ` (${l.channel})` : ""}: ${l.result ?? "no result yet"} id=${l.id}`);
  }
  lines.push("");
  return lines;
}
