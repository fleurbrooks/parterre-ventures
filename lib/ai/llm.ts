import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { costUsd, getModel, priceFor, type ModelInfo, type Usage } from "./models";

export interface ToolDef {
  name: string;
  description: string;
  input_schema: {
    type: "object";
    properties: Record<string, unknown>;
    required: string[];
    additionalProperties: false;
  };
}

export interface Turn {
  role: "user" | "assistant";
  text: string;
}

export interface UsageRecord {
  provider: string;
  model: string;
  usage: Usage;
  costUsd: number;
}

export interface AgentRun {
  modelId: string;
  /** Stable instructions. Cached, so keep it identical between calls. */
  system: string;
  /** Venture context for this run. Cached for the length of the run. */
  context: string;
  turns: Turn[];
  tools?: ToolDef[];
  execute?: (name: string, input: Record<string, unknown>) => Promise<string>;
  effort?: "low" | "medium" | "high";
  maxSteps?: number;
  onUsage: (u: UsageRecord) => Promise<void>;
}

export interface AgentResult {
  text: string;
  refused: boolean;
}

let anthropic: Anthropic | null = null;
let openai: OpenAI | null = null;

export async function runAgent(run: AgentRun): Promise<AgentResult> {
  const info = getModel(run.modelId);
  return info.provider === "anthropic" ? runAnthropic(info, run) : runOpenAI(info, run);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

async function runAnthropic(info: ModelInfo, run: AgentRun): Promise<AgentResult> {
  anthropic ??= new Anthropic();
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = run.turns.map((t) => ({
    role: t.role,
    content: t.text,
  }));
  const tools: Anthropic.Beta.Messages.BetaTool[] | undefined = run.tools?.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.input_schema,
    // Not strict: with many tools, strict schemas compile into a grammar the API refuses as too large.
    // Inputs are checked when each tool runs instead.
  }));
  const maxSteps = run.maxSteps ?? 8;
  let lastText = "";

  for (let step = 0; step < maxSteps; step++) {
    const res = await anthropic.beta.messages.create({
      model: info.model,
      max_tokens: 16000,
      system: [
        { type: "text", text: run.system, cache_control: { type: "ephemeral" } },
        { type: "text", text: run.context, cache_control: { type: "ephemeral" } },
      ],
      messages,
      // Cache the growing conversation too, so each step of the tool loop starts faster and costs less.
      cache_control: { type: "ephemeral" },
      ...(tools?.length ? { tools } : {}),
      output_config: { effort: run.effort ?? "medium" },
      // If a safety check declines, the API retries on a suitable fallback model.
      ...(info.fallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    });

    const usage: Usage = {
      input: res.usage.input_tokens,
      output: res.usage.output_tokens,
      cacheRead: res.usage.cache_read_input_tokens ?? 0,
      cacheWrite: res.usage.cache_creation_input_tokens ?? 0,
    };
    const priced = priceFor("anthropic", res.model) ?? info;
    await run.onUsage({ provider: "anthropic", model: res.model, usage, costUsd: costUsd(priced, usage) });

    const text = res.content
      .filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    if (text) lastText = text;

    if (res.stop_reason === "refusal") return { text: lastText, refused: true };

    if (res.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: res.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
      continue;
    }

    if (res.stop_reason === "tool_use" && run.execute) {
      const calls = res.content.filter(
        (b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === "tool_use",
      );
      messages.push({ role: "assistant", content: res.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
      // In order: steps the PM adds should keep the order it gave them.
      const results: Anthropic.Beta.Messages.BetaToolResultBlockParam[] = [];
      for (const call of calls) {
        if (!isPlainObject(call.input)) {
          results.push({ type: "tool_result", tool_use_id: call.id, content: "INVALID_JSON: send the input again.", is_error: true });
          continue;
        }
        try {
          results.push({ type: "tool_result", tool_use_id: call.id, content: await run.execute(call.name, call.input) });
        } catch (e) {
          results.push({ type: "tool_result", tool_use_id: call.id, content: `Error: ${(e as Error).message}`, is_error: true });
        }
      }
      // All results go back in one user message.
      messages.push({ role: "user", content: results });
      continue;
    }

    return { text: lastText, refused: false };
  }
  return { text: lastText, refused: false };
}

async function runOpenAI(info: ModelInfo, run: AgentRun): Promise<AgentResult> {
  openai ??= new OpenAI();
  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: `${run.system}\n\n${run.context}` },
    ...run.turns.map((t) => ({ role: t.role, content: t.text }) as OpenAI.Chat.Completions.ChatCompletionMessageParam),
  ];
  const tools: OpenAI.Chat.Completions.ChatCompletionTool[] | undefined = run.tools?.map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description, parameters: t.input_schema, strict: true },
  }));
  const maxSteps = run.maxSteps ?? 8;
  let lastText = "";

  for (let step = 0; step < maxSteps; step++) {
    const res = await openai.chat.completions.create({
      model: info.model,
      messages,
      ...(tools?.length ? { tools } : {}),
    });
    const cached = res.usage?.prompt_tokens_details?.cached_tokens ?? 0;
    const usage: Usage = {
      input: (res.usage?.prompt_tokens ?? 0) - cached,
      output: res.usage?.completion_tokens ?? 0,
      cacheRead: cached,
      cacheWrite: 0,
    };
    await run.onUsage({ provider: "openai", model: res.model, usage, costUsd: costUsd(info, usage) });

    const choice = res.choices[0];
    const msg = choice?.message;
    if (msg?.content) lastText = msg.content.trim();
    if (msg?.refusal) return { text: msg.refusal, refused: true };

    const calls = msg?.tool_calls ?? [];
    if (calls.length && run.execute) {
      messages.push(msg as OpenAI.Chat.Completions.ChatCompletionMessageParam);
      for (const call of calls) {
        if (call.type !== "function") continue;
        let input: unknown;
        try {
          input = JSON.parse(call.function.arguments);
        } catch {
          input = null;
        }
        let content: string;
        if (!isPlainObject(input)) content = "INVALID_JSON: send the input again.";
        else {
          try {
            content = await run.execute(call.function.name, input);
          } catch (e) {
            content = `Error: ${(e as Error).message}`;
          }
        }
        messages.push({ role: "tool", tool_call_id: call.id, content });
      }
      continue;
    }
    return { text: lastText, refused: false };
  }
  return { text: lastText, refused: false };
}
