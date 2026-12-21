import type { ContextResult, ContextTurn, Session, SessionContext, Trim } from "@/platform/ipc";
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

/** What to leave out of a trimmed copy (#32). */
export interface TrimChoice {
  /** Tool results to empty, by tool call id. */
  empty: ReadonlySet<string>;
  /** Turns to leave out, by id. */
  remove: ReadonlySet<string>;
  /** Leave out every turn before this one. */
  startFrom: string | null;
}

export const NO_TRIM: TrimChoice = { empty: new Set(), remove: new Set(), startFrom: null };

export function hasTrim(choice: TrimChoice): boolean {
  return choice.empty.size > 0 || choice.remove.size > 0 || choice.startFrom !== null;
}

/** `set` with `id` added, or taken out if it's there. */
export function toggled(set: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(set);
  if (!next.delete(id)) next.add(id);
  return next;
}

/** About what the note an emptied result leaves behind costs. */
const EMPTIED_TOKENS = 15;

/** What a trimmed copy would send, and how it differs from the original. */
export interface Trimmed {
  /** What the copy's next turn sends. */
  total: number;
  /** What comes before its first change: the part the cache still holds. */
  prefix: number;
  /** The thinking it drops (the API refuses thinking after an edit, `domain/trim`). */
  thinkingDropped: number;
  /** Whether turn `i` is in the copy. */
  kept: (i: number) => boolean;
}

/**
 * What `choice` makes of `context`. The copy first differs from the original at
 * its first removed turn or emptied result, or at once when it starts later on.
 * Thinking goes from the first turn whose history changed: the one after a
 * removed turn, one with an emptied result, or every turn kept after a new start.
 * A turn left out keeps its standing context (CLAUDE.md, skills, tools).
 */
export function trimmed(context: SessionContext, choice: TrimChoice): Trimmed {
  const { turns } = context;
  const start = Math.max(
    0,
    turns.findIndex((t) => t.id === choice.startFrom),
  );
  const removed = turns.flatMap((t, i) => (choice.remove.has(t.id) ? [i] : []));
  const emptied = turns.flatMap((t, i) =>
    t.results.some((r) => choice.empty.has(r.id)) ? [i] : [],
  );
  const firstDiff = Math.min(start > 0 ? 0 : Infinity, ...removed, ...emptied);
  const thinkingFrom = Math.min(
    start > 0 ? start : Infinity,
    ...removed.map((i) => i + 1),
    ...emptied,
  );
  const kept = (i: number) => i >= start && !choice.remove.has(turns[i].id);

  let total = context.fixed;
  let prefix = context.fixed;
  let thinkingDropped = 0;
  turns.forEach((turn, i) => {
    if (i < firstDiff) prefix += turn.tokens;
    if (!kept(i)) {
      total += turn.standing;
      return;
    }
    const gone = turn.results.filter((r) => choice.empty.has(r.id));
    let size = turn.tokens - gone.reduce((sum, r) => sum + r.tokens - EMPTIED_TOKENS, 0);
    if (i >= thinkingFrom) {
      size -= turn.thinking;
      thinkingDropped += turn.thinking;
    }
    total += Math.max(0, size);
  });
  return { total, prefix, thinkingDropped, kept };
}

/** How long a conversation's cache stays warm after its last reply (Claude Code's is the 1-hour kind). */
const CACHE_LIFE_MS = 3_600_000;

/** What a trim costs and saves at the cache's prices. Dollars are null without a known price. */
export interface TrimCost {
  /** Whether the cache is still warm: the last reply came under an hour ago. */
  warm: boolean;
  /** Tokens the copy's first turn writes to the cache. */
  rewrite: number;
  /** What the copy's first turn costs beyond the original's next one; negative when it's cheaper at once. */
  extra: number | null;
  /** What every later turn saves. */
  perTurn: number | null;
  /** Turns until the trim has paid for itself: 0 when it costs nothing extra, null when it never does. */
  payback: number | null;
}

/**
 * The trade-off of trimming now. With the cache warm, the original's next turn
 * reads everything from it, while the copy reads only what comes before its first
 * change and writes the rest (a 1-hour write costs twice the input price). Once
 * the cache has expired, both write everything, so the trim is free.
 */
export function trimCost(
  context: SessionContext,
  before: number,
  after: Trimmed,
  now = Date.now(),
): TrimCost {
  const lastReply = context.last_reply_at ? Date.parse(context.last_reply_at) : NaN;
  const warm = now - lastReply < CACHE_LIFE_MS;
  const rewrite = warm ? after.total - after.prefix : after.total;
  const prices = context.prices;
  if (prices?.input == null || prices.cache_read == null) {
    return { warm, rewrite, extra: null, perTurn: null, payback: null };
  }
  const read = prices.cache_read / 1_000_000;
  const write = (2 * prices.input) / 1_000_000;
  const originalNext = warm ? before * read : before * write;
  const copyFirst = warm ? after.prefix * read + rewrite * write : after.total * write;
  const extra = copyFirst - originalNext;
  const perTurn = (before - after.total) * read;
  const payback = extra <= 0 ? 0 : perTurn > 0 ? Math.ceil(extra / perTurn) : null;
  return { warm, rewrite, extra, perTurn, payback };
}

/** Screenshots and other images, except in the last `recent` turns. */
export function olderImages(context: SessionContext, recent: number): string[] {
  return context.turns
    .slice(0, Math.max(0, context.turns.length - recent))
    .flatMap((turn) => turn.results.filter((r) => r.image).map((r) => r.id));
}

/** Tool results bigger than `tokens`. */
export function resultsOver(context: SessionContext, tokens: number): string[] {
  return context.turns.flatMap((turn) =>
    turn.results.filter((r) => r.tokens > tokens).map((r) => r.id),
  );
}

/** The choice as the backend takes it. */
export function toTrim(choice: TrimChoice): Trim {
  return {
    empty_results: [...choice.empty],
    remove_turns: [...choice.remove],
    start_from: choice.startFrom,
  };
}

/**
 * What a saved trimmed copy can do next. Cards are another feature's, so the
 * view wires these.
 */
export interface TrimActions {
  /** The card running the original conversation, if any. */
  cardName: string | null;
  /** Restarts that card in the copy; the original goes to its history menu. */
  switchCard: (copy: Session) => void;
  openInCard: (copy: Session) => void;
}
