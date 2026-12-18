import type { ContextResult, ContextTurn, SessionContext } from "@/platform/ipc";
import { baseName } from "@/shared/lib/paths";

/** The tools whose label is a file's path. */
const FILE_TOOLS = new Set(["Read", "Write", "Edit", "MultiEdit", "NotebookEdit"]);

/** What the next turn sends: the system prompt and tools, then every turn. */
export function contextTotal(context: SessionContext): number {
  return context.turns.reduce((sum, turn) => sum + turn.tokens, context.fixed);
}

/** How much of the model's context window `tokens` fills, 0–1; null when the window isn't known. */
export function windowShare(context: SessionContext, tokens: number): number | null {
  return context.window ? tokens / context.window : null;
}

/** What a turn is called: its prompt, or what comes before the first one. */
export function turnLabel(turn: ContextTurn, context: SessionContext): string {
  if (turn.prompt) return turn.prompt;
  return context.compacted ? "Summary of the earlier conversation" : "Before the first prompt";
}

/** What a result's tool ran on, short: a file's name rather than its whole path. */
export function resultLabel(result: ContextResult): string {
  return FILE_TOOLS.has(result.tool) && result.label ? baseName(result.label) : result.label;
}

/** A turn's tool results, largest first. */
export function largestResults(turn: ContextTurn): ContextResult[] {
  return [...turn.results].sort((a, b) => b.tokens - a.tokens);
}
