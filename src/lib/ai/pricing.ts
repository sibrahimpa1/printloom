/** USD per million tokens (Claude API list prices). */
const PRICES: Record<string, { input: number; output: number }> = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-opus-5": { input: 5, output: 25 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-fable-5-1": { input: 10, output: 50 },
};

export function costUsd(model: string, inputTokens: number, outputTokens: number): number {
  const p = PRICES[model] ?? PRICES["claude-opus-5-5"];
  return (inputTokens * p.input + outputTokens * p.output) / 1_000_000;
}

/** Credits a generation costs. Longer documents cost more. */
export function creditsFor(kind: "document" | "spreadsheet", pages: number): number {
  if (kind === "spreadsheet") return 1;
  if (pages <= 6) return 1;
  if (pages <= 15) return 2;
  return 3;
}
