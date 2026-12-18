import { describe, expect, it } from "vitest";
import type { ContextTurn, SessionContext } from "@/platform/ipc";
import { contextTotal, largestResults, resultLabel, turnLabel, windowShare } from "./context";

const turn = (tokens: number, prompt: string | null = "hi"): ContextTurn => ({
  id: `t${tokens}`,
  prompt,
  tokens,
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
