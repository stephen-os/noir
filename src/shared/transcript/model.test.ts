import { describe, expect, it } from "vitest";
import { indexTranscript, visibleMessages, widgetShowsResult } from "./model";
import type { ClaudeStreamMessage } from "./types";

const call = (id: string, name: string): ClaudeStreamMessage => ({
  type: "assistant",
  message: { content: [{ type: "tool_use", id, name, input: {} }] },
});
const result = (id: string): ClaudeStreamMessage => ({
  type: "user",
  message: { content: [{ type: "tool_result", tool_use_id: id, content: "ok" }] },
});
const said = (text: string): ClaudeStreamMessage => ({
  type: "user",
  message: { content: [{ type: "text", text }] },
});

describe("indexTranscript", () => {
  it("finds each tool call and its result by id", () => {
    const index = indexTranscript([call("t1", "Bash"), result("t1")]);
    expect(index.calls.get("t1").name).toBe("Bash");
    expect(index.results.get("t1").content).toBe("ok");
  });
});

describe("widgetShowsResult", () => {
  it("knows the tools with their own result display, and every MCP tool", () => {
    expect(widgetShowsResult({ name: "Read" })).toBe(true);
    expect(widgetShowsResult({ name: "mcp__github__search" })).toBe(true);
    expect(widgetShowsResult({ name: "SomeNewTool" })).toBe(false);
    expect(widgetShowsResult(undefined)).toBe(false);
  });
});

describe("visibleMessages", () => {
  it("drops results already shown by their tool's widget, keeps the others", () => {
    const messages = [call("t1", "Bash"), result("t1"), call("t2", "SomeNewTool"), result("t2")];
    const visible = visibleMessages(messages, indexTranscript(messages));
    expect(visible).toEqual([messages[0], messages[2], messages[3]]);
  });

  it("drops meta and empty user turns, keeps text", () => {
    const meta: ClaudeStreamMessage = { ...said("hidden"), isMeta: true };
    const empty: ClaudeStreamMessage = { type: "user", message: { content: [] } };
    const messages = [meta, empty, said("hello")];
    expect(visibleMessages(messages, indexTranscript(messages))).toEqual([said("hello")]);
  });
});
