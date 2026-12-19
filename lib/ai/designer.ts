import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI, { toFile } from "openai";
import { createAdminClient } from "@/lib/supabase/admin";
import { cleanSvg } from "@/lib/blocks";
import { costUsd, getModel } from "./models";
import { DESIGN_KINDS, IMAGE_PRICE, IMAGE_SHAPES, imageModel, type DesignKind } from "@/lib/design";

type Admin = ReturnType<typeof createAdminClient>;

/**
 * The Graphic designer. Two ways of working:
 * - artwork: print-ready vector artwork (SVG) drawn by Claude at the exact size asked for. Labels, logos,
 *   wordmarks, stickers, swing tags, simple social tiles. Crisp at any size and editable in Canva or Illustrator.
 * - image: pictures from an image model (OpenAI GPT Image): product mockups, lifestyle scenes, mood images,
 *   a label shown on a photo of the real bottle. Needs OPENAI_API_KEY.
 * Every run's cost is logged in ai_usage (purpose "designer") and on the design itself.
 */

const ARTWORK_SYSTEM = `You are the Graphic designer on a small venture's AI team, in Australia. You make finished, print-ready vector artwork as SVG.
Rules for every SVG:
- Complete and self-contained: <svg xmlns="http://www.w3.org/2000/svg" ...>…</svg>. No scripts, no external images, links or fonts, no <foreignObject>.
- When a physical size is given (for example "70 x 30 mm"), set width and height in mm (width="70mm" height="30mm") and a viewBox in the same millimetre units (viewBox="0 0 70 30"), so it prints at exactly that size. Keep text and key marks at least 2 mm inside the edge (safe area), and make text no smaller than about 1.6 mm cap height (about 6 pt) so it stays legible.
- Without a physical size use a sensible pixel viewBox (logos 0 0 600 400, square posts 0 0 1080 1080, stories 0 0 1080 1920).
- Fonts: name the brand fonts first, then safe fallbacks, e.g. font-family="Newsreader, Georgia, 'Times New Roman', serif" or "Manrope, Helvetica, Arial, sans-serif".
- Use the brand colours. Clean, elevated, generous spacing, strong hierarchy. Each option should be a genuinely different direction, not a recolour.
- Labels for skincare, food or drink: include the product name, the variant, the volume with a space and lower-case unit (e.g. "10 mL"), and room for what the label law needs (for cosmetics in Australia: ingredients list in INCI names, the supplier's name and Australian address, and batch/use-by if relevant). Use text that is clearly a placeholder, like "Ingredients: [INCI list]", where you don't know the facts. Never invent claims (no "cures", no "clinically proven").
- Keep each SVG under about 25 KB.
Return the designs with the deliver_designs tool. Australian English.`;

const DELIVER: Anthropic.Messages.Tool = {
  name: "deliver_designs",
  description: "Hand over the finished designs.",
  input_schema: {
    type: "object",
    properties: {
      note: { type: "string", description: "One or two plain sentences for the founder: what you made and how to use it (e.g. print at 100% on A4 label sheets)." },
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            label: { type: "string", description: "Short name of this option, e.g. 'Botanical line' or 'Arnica, option A'." },
            svg: { type: "string" },
          },
          required: ["label", "svg"],
        },
      },
    },
    required: ["note", "items"],
  },
};

type DesignRow = {
  id: string;
  venture_id: string;
  kind: string;
  mode: "artwork" | "image";
  brief: string;
  size_note: string | null;
  count: number;
  reference_file_id: string | null;
  based_on: string | null;
  requested_by_type: string;
};

async function brandContext(admin: Admin, ventureId: string) {
  const [{ data: v }, { data: kit }] = await Promise.all([
    admin.from("ventures").select("name,one_liner,original_idea,headline").eq("id", ventureId).maybeSingle(),
    admin.from("brand_kits").select("*").eq("venture_id", ventureId).maybeSingle(),
  ]);
  const colours = Array.isArray(kit?.colours) ? (kit!.colours as { hex: string; name?: string }[]) : [];
  return [
    `Venture: ${v?.name ?? "(unnamed)"}${v?.one_liner ? ` — ${v.one_liner}` : ""}`,
    v?.original_idea ? `The idea: ${String(v.original_idea).slice(0, 1500)}` : "",
    v?.headline ? `Where it's up to: ${v.headline}` : "",
    kit
      ? [
          "Brand kit:",
          kit.tagline ? `- Tagline: ${kit.tagline}` : "",
          colours.length ? `- Colours: ${colours.map((c) => `${c.name ? `${c.name} ` : ""}${c.hex}`).join(", ")}` : "",
          kit.heading_font ? `- Heading font: ${kit.heading_font}` : "",
          kit.body_font ? `- Body font: ${kit.body_font}` : "",
          kit.voice ? `- Voice: ${kit.voice}` : "",
          kit.audience ? `- Audience: ${kit.audience}` : "",
          kit.avoid ? `- Avoid: ${kit.avoid}` : "",
        ]
          .filter(Boolean)
          .join("\n")
      : "No brand kit yet: propose a fitting palette and type yourself.",
  ]
    .filter(Boolean)
    .join("\n");
}

async function saveFile(admin: Admin, d: DesignRow, name: string, bytes: Buffer, mime: string, summary: string) {
  const path = `${d.venture_id}/designs/${d.id}/${crypto.randomUUID().slice(0, 8)}-${name.replace(/[^\w.-]+/g, "-").slice(0, 80)}`;
  const up = await admin.storage.from("venture-files").upload(path, bytes, { contentType: mime, upsert: false });
  if (up.error) throw new Error(`Couldn't save ${name}: ${up.error.message}`);
  const { data, error } = await admin
    .from("venture_files")
    .insert({ venture_id: d.venture_id, kind: "file", name, storage_path: path, mime, size_bytes: bytes.length, note: `Made by the Graphic designer: ${d.brief.slice(0, 160)}`, summary })
    .select("id")
    .single();
  if (error || !data) throw new Error(`Couldn't list ${name} in Files: ${error?.message ?? "unknown reason"}`);
  return data.id as string;
}

async function download(admin: Admin, fileId: string) {
  const { data: f } = await admin.from("venture_files").select("name,mime,storage_path,venture_id").eq("id", fileId).maybeSingle();
  if (!f?.storage_path) return null;
  const { data: blob } = await admin.storage.from("venture-files").download(f.storage_path);
  if (!blob) return null;
  return { name: f.name as string, mime: String(f.mime ?? ""), bytes: Buffer.from(await blob.arrayBuffer()), ventureId: f.venture_id as string };
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "design";

async function makeArtwork(admin: Admin, d: DesignRow) {
  const kind = DESIGN_KINDS[d.kind as DesignKind]?.label ?? "Design";
  const content: Anthropic.Messages.ContentBlockParam[] = [];
  // Changing an earlier design: show it the SVG it made before.
  if (d.based_on) {
    const { data: prev } = await admin.from("designs").select("brief,file_ids").eq("id", d.based_on).maybeSingle();
    const ids = Array.isArray(prev?.file_ids) ? (prev!.file_ids as string[]) : [];
    for (const id of ids.slice(0, 2)) {
      const f = await download(admin, id);
      if (f && f.mime === "image/svg+xml") content.push({ type: "text", text: `Earlier design "${f.name}" (brief: ${prev?.brief ?? ""}):\n${f.bytes.toString("utf8").slice(0, 25_000)}` });
    }
  }
  // A photo or picture to work from (the bottle, a sketch, an inspiration image).
  if (d.reference_file_id) {
    const f = await download(admin, d.reference_file_id);
    if (f && /^image\/(png|jpeg|webp|gif)$/.test(f.mime) && f.bytes.length < 5 * 1024 * 1024) {
      content.push({ type: "image", source: { type: "base64", media_type: f.mime as "image/png", data: f.bytes.toString("base64") } });
      content.push({ type: "text", text: `That picture is "${f.name}", for reference.` });
    }
  }
  content.push({
    type: "text",
    text: `${await brandContext(admin, d.venture_id)}\n\nMake: ${kind}\nSize: ${d.size_note || "(not given; choose a sensible size)"}\nHow many options: ${d.count}\n\nThe brief:\n${d.brief}`,
  });

  const info = getModel("anthropic:claude-sonnet-5-5");
  const res = await new Anthropic().messages.create({
    model: info.model,
    max_tokens: 32_000,
    system: ARTWORK_SYSTEM,
    tools: [DELIVER],
    tool_choice: { type: "tool", name: "deliver_designs" },
    messages: [{ role: "user", content }],
  });
  const cost = costUsd(info, { input: res.usage.input_tokens, output: res.usage.output_tokens, cacheRead: 0, cacheWrite: 0 });
  await admin.from("ai_usage").insert({
    venture_id: d.venture_id,
    provider: "anthropic",
    model: res.model,
    purpose: "designer",
    input_tokens: res.usage.input_tokens,
    output_tokens: res.usage.output_tokens,
    cache_read_tokens: 0,
    cache_write_tokens: 0,
    cost_usd: cost,
  });
  const call = res.content.find((b): b is Anthropic.Messages.ToolUseBlock => b.type === "tool_use");
  const input = (call?.input ?? {}) as { note?: string; items?: { label?: string; svg?: string }[] };
  const items = (input.items ?? [])
    .slice(0, 4)
    .map((i) => ({ label: String(i.label ?? "Option").slice(0, 80), svg: cleanSvg(String(i.svg ?? "")) }))
    .filter((i): i is { label: string; svg: string } => !!i.svg);
  if (!items.length) throw new Error("The designer didn't return any usable artwork. Try again, perhaps with a shorter brief.");
  const ids: string[] = [];
  for (const it of items) ids.push(await saveFile(admin, d, `${slug(it.label)}.svg`, Buffer.from(it.svg, "utf8"), "image/svg+xml", `${kind}: ${it.label}. Vector artwork (SVG).`));
  return { ids, cost, note: String(input.note ?? "").slice(0, 600), visuals: items };
}

let openai: OpenAI | null = null;

async function makeImages(admin: Admin, d: DesignRow) {
  if (!process.env.OPENAI_API_KEY) throw new Error("Pictures need an OpenAI key in the app's settings. Print-ready artwork works without one.");
  openai ??= new OpenAI();
  const kind = DESIGN_KINDS[d.kind as DesignKind]?.label ?? "Design";
  const shape = IMAGE_SHAPES.find((s) => d.size_note?.toLowerCase().startsWith(s.key)) ?? IMAGE_SHAPES[0];
  const prompt = `${kind} for a small Australian venture. ${await brandContext(admin, d.venture_id)}\n\nWhat to make:\n${d.brief}\n\nClean, elevated, natural light, realistic. Any text on the image must be spelled exactly as given in the brief; leave text out if none is given.`.slice(0, 30_000);
  const model = imageModel();

  // Start from a picture (the real bottle, an earlier design) when one is given.
  const ref = d.reference_file_id ? await download(admin, d.reference_file_id) : null;
  const usable = ref && /^image\/(png|jpeg|webp)$/.test(ref.mime) && ref.bytes.length < 20 * 1024 * 1024;
  const res = usable
    ? await openai.images.edit({ model, prompt, n: d.count, size: shape.size, quality: "medium", image: await toFile(ref!.bytes, ref!.name, { type: ref!.mime }) })
    : await openai.images.generate({ model, prompt, n: d.count, size: shape.size, quality: "medium" });

  const u = res.usage;
  const cost = u
    ? (u.input_tokens * IMAGE_PRICE.inputPerM + u.output_tokens * IMAGE_PRICE.outputPerM) / 1_000_000
    : IMAGE_PRICE.estimatePerImage * d.count;
  await admin.from("ai_usage").insert({
    venture_id: d.venture_id,
    provider: "openai",
    model,
    purpose: "designer",
    input_tokens: u?.input_tokens ?? 0,
    output_tokens: u?.output_tokens ?? 0,
    cache_read_tokens: 0,
    cache_write_tokens: 0,
    cost_usd: cost,
  });
  const ids: string[] = [];
  for (const [i, img] of (res.data ?? []).entries()) {
    if (!img.b64_json) continue;
    ids.push(await saveFile(admin, d, `${slug(kind)}-${i + 1}.png`, Buffer.from(img.b64_json, "base64"), "image/png", `${kind}, picture ${i + 1}. ${d.brief.slice(0, 200)}`));
  }
  if (!ids.length) throw new Error("The image model didn't return any pictures. Try again, perhaps with a different brief.");
  return { ids, cost, note: "", visuals: [] as { label: string; svg: string }[] };
}

/** Make one design request. Never throws: problems are saved on the design for the person to see. */
export async function runDesign(designId: string): Promise<{ ok: boolean; summary: string }> {
  const admin = createAdminClient();
  const { data } = await admin.from("designs").select("*").eq("id", designId).maybeSingle();
  if (!data) return { ok: false, summary: "That design request wasn't found." };
  const d = data as DesignRow;
  try {
    const out = d.mode === "image" ? await makeImages(admin, d) : await makeArtwork(admin, d);
    await admin
      .from("designs")
      .update({ status: "done", file_ids: out.ids, notes: out.note || null, cost_usd: out.cost, problem: null, updated_at: new Date().toISOString() })
      .eq("id", d.id);
    const kind = DESIGN_KINDS[d.kind as DesignKind]?.label ?? "design";
    const what = `${out.ids.length} ${d.mode === "image" ? (out.ids.length === 1 ? "picture" : "pictures") : out.ids.length === 1 ? "design" : "designs"}`;
    // Tell the venture, so the PM and everyone see it in the conversation.
    await admin.from("messages").insert({
      venture_id: d.venture_id,
      author_type: "specialist",
      agent_name: "Graphic designer",
      body: `I've made ${what} for: ${d.brief.slice(0, 200)}${d.brief.length > 200 ? "…" : ""}\n\n${out.note ? `${out.note}\n\n` : ""}[Open them in Design](/ventures/${d.venture_id}/design#d-${d.id}) to download, print, or ask for changes. They're saved in Files too. (Cost: US$${out.cost.toFixed(2)})`,
      blocks: out.visuals.length ? [{ id: crypto.randomUUID().slice(0, 8), type: "visuals", title: kind, items: out.visuals.map((v) => ({ label: v.label, svg: v.svg })) }] : [],
    });
    await admin.from("activity").insert({ venture_id: d.venture_id, actor_label: "Graphic designer", action: `Made ${what}: ${d.brief.slice(0, 80)}` });
    return { ok: true, summary: `Made ${what} (US$${out.cost.toFixed(2)}). They're on the Design page and in Files${out.note ? `. Designer's note: ${out.note}` : ""}.` };
  } catch (e) {
    const problem = (e as Error).message?.slice(0, 400) || "Something went wrong.";
    await admin.from("designs").update({ status: "failed", problem, updated_at: new Date().toISOString() }).eq("id", d.id);
    return { ok: false, summary: `The design didn't work: ${problem}` };
  }
}

/** Create a design request (from a person or the PM) and return its id. Access must be checked by the caller. */
export async function createDesign(
  admin: Admin,
  ventureId: string,
  input: { kind: string; mode: "artwork" | "image"; brief: string; size_note?: string | null; count?: number; reference_file_id?: string | null; based_on?: string | null },
  by: { id: string | null; type: "person" | "pm" },
) {
  const kind = input.kind in DESIGN_KINDS ? input.kind : "other";
  const { data, error } = await admin
    .from("designs")
    .insert({
      venture_id: ventureId,
      kind,
      mode: input.mode === "image" ? "image" : "artwork",
      brief: input.brief.slice(0, 4000),
      size_note: input.size_note?.slice(0, 120) || null,
      count: Math.min(4, Math.max(1, Math.round(input.count ?? 3))),
      reference_file_id: input.reference_file_id || null,
      based_on: input.based_on || null,
      requested_by: by.id,
      requested_by_type: by.type,
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(error?.message ?? "Couldn't save the request.");
  return data.id as string;
}
