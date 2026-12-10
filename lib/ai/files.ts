import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { createAdminClient } from "@/lib/supabase/admin";
import { costUsd, getModel } from "./models";

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
const TEXT_TYPES = /^(text\/|application\/(json|csv|xml))/;
const MAX_READ_BYTES = 20 * 1024 * 1024;

const PROMPT =
  "You are reading a file a founder added to one of her ventures, so the venture's Project Manager can use it. " +
  "Summarise what it is and the facts, figures, names, claims and open questions that matter for the business, in at most 200 words of plain text. " +
  "If it is an image, describe what it shows (product, packaging, mood, text on it). Australian English.";

const BRIEF_PROMPT =
  "You are reading part of a founder's brief for a new venture, so the venture's Project Manager can work from it. " +
  "Capture everything that matters, in the founder's own terms: the idea, goals, audience, product or offer, numbers, places, people, constraints, preferences, " +
  "decisions already made and open questions. Keep her wording where it carries intent. Use plain text with short headed sections, up to about 1,200 words. " +
  "If it is an image, describe what it shows (product, packaging, mood, text on it). Australian English.";

/**
 * Read one uploaded file with the cheapest Claude model and store a short summary.
 * Images, PDFs and plain-text files are read; other formats are noted for the person.
 */
export async function summariseFile(fileId: string, opts: { brief?: boolean } = {}) {
  const admin = createAdminClient();
  const { data: f } = await admin.from("venture_files").select("*").eq("id", fileId).single();
  if (!f || f.kind !== "file" || !f.storage_path) return;

  const mime = String(f.mime ?? "");
  const isImage = (IMAGE_TYPES as readonly string[]).includes(mime);
  const isPdf = mime === "application/pdf";
  const isText = TEXT_TYPES.test(mime) || /\.(md|txt|csv)$/i.test(f.name);
  if (!isImage && !isPdf && !isText) {
    await admin
      .from("venture_files")
      .update({ summary: "Saved. This file type can't be read automatically yet; a PDF copy can be." })
      .eq("id", fileId);
    return;
  }
  if (Number(f.size_bytes ?? 0) > MAX_READ_BYTES) {
    await admin.from("venture_files").update({ summary: "Saved. Too large to read automatically (over 20 MB)." }).eq("id", fileId);
    return;
  }

  const { data: blob, error } = await admin.storage.from("venture-files").download(f.storage_path);
  if (error || !blob) return;
  const bytes = Buffer.from(await blob.arrayBuffer());

  const content: Anthropic.Messages.ContentBlockParam[] = [];
  if (isImage) {
    content.push({ type: "image", source: { type: "base64", media_type: mime as (typeof IMAGE_TYPES)[number], data: bytes.toString("base64") } });
  } else if (isPdf) {
    content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: bytes.toString("base64") } });
  } else {
    content.push({ type: "text", text: `File "${f.name}":\n\n${bytes.toString("utf8").slice(0, 60_000)}` });
  }
  content.push({ type: "text", text: `${opts.brief ? BRIEF_PROMPT : PROMPT}${f.note ? `\n\nThe founder's note on it: ${f.note}` : ""}` });

  const info = getModel("anthropic:claude-haiku-5-5");
  const client = new Anthropic();
  const res = await client.messages.create({ model: info.model, max_tokens: opts.brief ? 4000 : 1200, messages: [{ role: "user", content }] });
  const summary = res.content
    .filter((b): b is Anthropic.Messages.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
  const usage = { input: res.usage.input_tokens, output: res.usage.output_tokens, cacheRead: 0, cacheWrite: 0 };
  await admin.from("ai_usage").insert({
    venture_id: f.venture_id,
    provider: "anthropic",
    model: res.model,
    purpose: "file-reader",
    input_tokens: usage.input,
    output_tokens: usage.output,
    cache_read_tokens: 0,
    cache_write_tokens: 0,
    cost_usd: costUsd(info, usage),
  });
  await admin.from("venture_files").update({ summary: summary || "Saved." }).eq("id", fileId);
}
