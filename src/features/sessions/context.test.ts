import { describe, expect, it } from "vitest";
import type { ContextTurn, SessionContext } from "@/platform/ipc";
import {
  NO_TRIM,
  contextTotal,
  largestResults,
  olderImages,
  resultLabel,
  resultsOver,
  trimCost,
  trimmed,
  turnLabel,
  windowShare,
  type TrimChoice,
} from "./context";

const turn = (tokens: number, prompt: string | null = "hi"): ContextTurn => ({
  id: `t${tokens}`,
  prompt,
  tokens,
  thinking: 0,
  standing: 0,
  results: [],
});

const context = (overrides: Partial<SessionContext> = {}): SessionContext => ({
  turns: [turn(1000, null), turn(3000)],
  compacted: true,
  fixed: 6000,
  window: 1_000_000,
  ...overrides,
});

describe("context", () => {
  it("adds the system prompt and tools to every turn", () => {
    expect(contextTotal(context())).toBe(10_000);
    expect(windowShare(context(), 10_000)).toBe(0.01);
    expect(windowShare(context({ window: null }), 10_000)).toBeNull();
  });

  it("names what comes before the first prompt", () => {
    expect(turnLabel(turn(1, null), context())).toBe("Summary of the earlier conversation");
    expect(turnLabel(turn(1, null), context({ compacted: false }))).toBe("Before the first prompt");
    expect(turnLabel(turn(1, "Fix the build"), context())).toBe("Fix the build");
  });

  it("lists a turn's results largest first", () => {
    const result = (id: string, tokens: number) => ({
      id,
      tool: "Read",
      label: "",
      tokens,
      image: false,
    });
    const t = { ...turn(10), results: [result("a", 5), result("b", 50), result("c", 20)] };
    expect(largestResults(t).map((r) => r.id)).toEqual(["b", "c", "a"]);
    expect(t.results[0].id).toBe("a");
  });

  it("shows a file's name for the file tools", () => {
    const result = (tool: string, label: string) => ({
      id: "r",
      tool,
      label,
      tokens: 1,
      image: false,
    });
    expect(resultLabel(result("Read", "C:\\dev\\noir\\src\\main.tsx"))).toBe("main.tsx");
    expect(resultLabel(result("Bash", "cat C:\\dev\\a.txt"))).toBe("cat C:\\dev\\a.txt");
  });
});

describe("trimming", () => {
  const result = (id: string, tokens: number, image = false) => ({
    id,
    tool: "Read",
    label: "",
    tokens,
    image,
  });
  // 1000 of system prompt and tools, then three turns with their thinking.
  const ctx: SessionContext = {
    turns: [
      {
        id: "a",
        prompt: "a",
        tokens: 1000,
        thinking: 100,
        standing: 300,
        results: [result("ra", 400, true)],
      },
      {
        id: "b",
        prompt: "b",
        tokens: 2000,
        thinking: 200,
        standing: 0,
        results: [result("rb", 1000)],
      },
      { id: "c", prompt: "c", tokens: 500, thinking: 50, standing: 0, results: [] },
    ],
    compacted: false,
    fixed: 1000,
    window: 1_000_000,
    prices: { input: 4, cache_read: 0.2 },
    last_reply_at: "2026-12-20T12:00:00Z",
  };
  const choice = (c: Partial<TrimChoice>): TrimChoice => ({ ...NO_TRIM, ...c });

  it("removes a turn, keeping the thinking before it and dropping it after", () => {
    const after = trimmed(ctx, choice({ remove: new Set(["b"]) }));
    expect(after).toMatchObject({ total: 1000 + 1000 + 450, prefix: 2000, thinkingDropped: 50 });
    expect([0, 1, 2].map(after.kept)).toEqual([true, false, true]);
  });

  it("empties a result, leaving a short note, and drops the thinking from that turn on", () => {
    const after = trimmed(ctx, choice({ empty: new Set(["ra"]) }));
    expect(after.total).toBe(1000 + (1000 - 385 - 100) + 1800 + 450);
    expect(after.prefix).toBe(1000);
    expect(after.thinkingDropped).toBe(350);
  });

  it("starts from a later turn, with all its thinking gone and the standing context kept", () => {
    // a's 300 of CLAUDE.md and the like stays.
    expect(trimmed(ctx, choice({ startFrom: "c" }))).toMatchObject({ total: 1750, prefix: 1000 });
    // Nothing chosen changes nothing.
    expect(trimmed(ctx, NO_TRIM)).toMatchObject({ total: contextTotal(ctx), thinkingDropped: 0 });
  });

  it("weighs the cache rewrite against what every later turn saves", () => {
    const before = contextTotal(ctx);
    const after = trimmed(ctx, choice({ remove: new Set(["b"]) }));
    const last = Date.parse(ctx.last_reply_at!);
    // Warm: the copy reads 2000 from the cache and writes 450 at twice the input price.
    const warm = trimCost(ctx, before, after, last + 10 * 60_000);
    expect(warm.warm).toBe(true);
    expect(warm.rewrite).toBe(450);
    expect(warm.extra).toBeCloseTo(2000 * 0.2e-6 + 450 * 8e-6 - 4500 * 0.2e-6);
    expect(warm.perTurn).toBeCloseTo(2050 * 0.2e-6);
    expect(warm.payback).toBe(8);
    // Expired: both write everything, so the trim costs nothing extra.
    const cold = trimCost(ctx, before, after, last + 2 * 3_600_000);
    expect(cold).toMatchObject({ warm: false, rewrite: 2450, payback: 0 });
    expect(cold.extra).toBeLessThan(0);
    // Without a price, only tokens.
    expect(trimCost({ ...ctx, prices: null }, before, after, last)).toMatchObject({
      extra: null,
      payback: null,
    });
  });

  it("finds older screenshots and big results to empty in bulk", () => {
    expect(olderImages(ctx, 2)).toEqual(["ra"]);
    expect(olderImages(ctx, 3)).toEqual([]);
    expect(resultsOver(ctx, 500)).toEqual(["rb"]);
  });
});
