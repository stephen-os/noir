import { describe, expect, it } from "vitest";
import { indexTranscript, toolResultText } from "./model";
import type { ClaudeStreamMessage } from "./types";

const call = (id: string, name: string): ClaudeStreamMessage => ({
  type: "assistant",
  message: { content: [{ type: "tool_use", id, name, input: {} }] },
});
const result = (id: string): ClaudeStreamMessage => ({
  type: "user",
  message: { content: [{ type: "tool_result", tool_use_id: id, content: "ok" }] },
});

describe("indexTranscript", () => {
  it("finds each tool call and its result by id", () => {
    const index = indexTranscript([call("t1", "Bash"), result("t1")]);
    expect(index.calls.get("t1").name).toBe("Bash");
    expect(index.results.get("t1").content).toBe("ok");
  });
});

describe("toolResultText", () => {
  it("reads string content as is", () => {
    expect(toolResultText({ content: "done" })).toBe("done");
  });

  it("reads an object's text", () => {
    expect(toolResultText({ content: { text: "done" } })).toBe("done");
  });

  it("joins a list of strings and text blocks, and shows other blocks as JSON", () => {
    const content = ["one", { type: "text", text: "two" }, { type: "image" }];
    expect(toolResultText({ content })).toBe('one\ntwo\n{"type":"image"}');
  });

  it("shows any other object as indented JSON", () => {
    expect(toolResultText({ content: { files: 2 } })).toBe('{\n  "files": 2\n}');
  });

  it("is empty without a result or content", () => {
    expect(toolResultText(undefined)).toBe("");
    expect(toolResultText(null)).toBe("");
    expect(toolResultText({})).toBe("");
    expect(toolResultText({ content: 0 })).toBe("");
  });
});
