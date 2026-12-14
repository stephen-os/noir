import { describe, expect, it } from "vitest";
import type { AgentRun } from "@/platform/ipc";
import {
  formatDuration,
  modelName,
  parseDbTime,
  parseOutput,
  runAsMarkdown,
  runDuration,
  runSummary,
} from "./model";

const run = (over: Partial<AgentRun>): AgentRun => ({
  id: 1,
  agent_id: 1,
  agent_name: "Reviewer",
  agent_icon: "bot",
  task: "Review",
  model: "sonnet",
  project_path: "C:\\dev\\app",
  session_id: "",
  status: "completed",
  pid: null,
  process_started_at: null,
  created_at: "2026-12-13 10:00:00",
  completed_at: null,
  ...over,
});

describe("times", () => {
  it("reads SQLite's zone-less timestamps as UTC", () => {
    expect(parseDbTime("2026-12-13 10:00:00").toISOString()).toBe("2026-12-13T10:00:00.000Z");
    expect(parseDbTime("2026-12-13T10:00:00+00:00").toISOString()).toBe("2026-12-13T10:00:00.000Z");
  });

  it("times a run from its process start, and only once it's finished", () => {
    expect(runDuration(run({}))).toBeNull();
    const finished = run({
      process_started_at: "2026-12-13T10:00:05+00:00",
      completed_at: "2026-12-13 10:01:10",
    });
    expect(runDuration(finished)).toBe(65_000);
    expect(formatDuration(65_000)).toBe("1m 5s");
    expect(formatDuration(4_200)).toBe("4s");
  });
});

describe("output", () => {
  const jsonl = [
    JSON.stringify({ type: "system", subtype: "init", session_id: "s1" }),
    "not json",
    JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "Hi" }] } }),
    JSON.stringify({
      type: "result",
      result: "Done",
      duration_ms: 1200,
      total_cost_usd: 0.05,
      num_turns: 2,
    }),
    "",
  ].join("\n");

  it("parses stream-json lines and skips the rest", () => {
    expect(parseOutput(jsonl).map((m) => m.type)).toEqual(["system", "assistant", "result"]);
  });

  it("summarizes from the result message", () => {
    expect(runSummary(parseOutput(jsonl))).toEqual({
      durationMs: 1200,
      costUsd: 0.05,
      turns: 2,
      isError: false,
    });
    expect(runSummary([])).toBeNull();
  });

  it("copies as Markdown with current model names", () => {
    const md = runAsMarkdown("Reviewer", "Review", "opus", parseOutput(jsonl));
    expect(md).toContain("**Model:** Opus");
    expect(md).toContain("Hi");
    expect(md).toContain("## Result\n\nDone");
    expect(modelName("claude-opus-5-5")).toBe("claude-opus-5-5");
  });
});
