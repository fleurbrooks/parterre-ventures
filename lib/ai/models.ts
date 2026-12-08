// The model switchboard's catalogue. Prices are US$ per million tokens.
// Sources: Anthropic's model price list and https://developers.openai.com/api/docs/pricing
// (both checked December 2026). Update here when providers change prices.

export type Provider = "anthropic" | "openai";
export type Tier = "pm" | "specialist" | "quick";

export interface ModelInfo {
  id: string; // "provider:model"
  provider: Provider;
  model: string;
  label: string;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  /** Server-side refusal fallback ("default" routing). Not offered on every model. */
  fallback: boolean;
}

export const MODELS: ModelInfo[] = [
  { id: "anthropic:claude-opus-5-5", provider: "anthropic", model: "claude-opus-5-5", label: "Claude Opus 5.5 (top)", input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5, fallback: true },
  { id: "anthropic:claude-sonnet-5-5", provider: "anthropic", model: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (mid)", input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5, fallback: true },
  { id: "anthropic:claude-haiku-5-5", provider: "anthropic", model: "claude-haiku-5-5", label: "Claude Haiku 5.5 (cheapest)", input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125, fallback: false },
  { id: "openai:gpt-6.2-astra", provider: "openai", model: "gpt-6.2-astra", label: "OpenAI GPT-6.2 Astra (top)", input: 8, output: 40, cacheRead: 0.4, cacheWrite: 8, fallback: false },
  { id: "openai:gpt-6.2-sol", provider: "openai", model: "gpt-6.2-sol", label: "OpenAI GPT-6.2 Sol (mid)", input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2, fallback: false },
  { id: "openai:gpt-6-luna", provider: "openai", model: "gpt-6-luna", label: "OpenAI GPT-6 Luna (cheapest)", input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.1, fallback: false },
];

export const TIER_LABELS: Record<Tier, string> = {
  pm: "Project Manager: planning, reviews, decisions",
  specialist: "Specialists: research, drafting, modelling",
  quick: "Quick jobs: naming, sorting, summaries",
};

export function providerAvailable(p: Provider): boolean {
  return p === "anthropic" ? !!process.env.ANTHROPIC_API_KEY : !!process.env.OPENAI_API_KEY;
}

export function getModel(id: string): ModelInfo {
  const found = MODELS.find((m) => m.id === id);
  if (found && providerAvailable(found.provider)) return found;
  // Unknown or unavailable provider: fall back to the Claude model of the same tier.
  const tierDefault = id.includes("haiku") || id.includes("luna")
    ? "anthropic:claude-haiku-5-5"
    : id.includes("sonnet") || id.includes("sol")
      ? "anthropic:claude-sonnet-5-5"
      : "anthropic:claude-opus-5-5";
  return MODELS.find((m) => m.id === tierDefault)!;
}

/** Look up a price row by the model name a provider reports back (it may differ after a fallback). */
export function priceFor(provider: Provider, model: string): ModelInfo | undefined {
  return MODELS.find((m) => m.provider === provider && model.startsWith(m.model));
}

export interface Usage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export function costUsd(info: ModelInfo, u: Usage): number {
  return (
    (u.input * info.input + u.output * info.output + u.cacheRead * info.cacheRead + u.cacheWrite * info.cacheWrite) /
    1_000_000
  );
}
