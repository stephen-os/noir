import { describe, expect, it } from "vitest";
import { classifyToolResult, indexTranscript, toolResultText, withoutPasteTags } from "./model";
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

describe("classifyToolResult", () => {
  const answer = (content: unknown, extra = {}) => ({ tool_use_id: "t1", content, ...extra });

  it("splits out a system reminder, whatever the tool", () => {
    const text = "before\n<system-reminder>\nmind this\n</system-reminder>\nafter";
    expect(classifyToolResult(answer(text), { name: "Read" })).toEqual({
      kind: "reminder",
      before: "before",
      reminder: "mind this",
      after: "after",
    });
  });

  it("knows Edit and MultiEdit reports by their wording", () => {
    const edit = "The file a.ts has been updated. Here's the result of running `cat -n` on it";
    expect(classifyToolResult(answer(edit), undefined)).toEqual({ kind: "edit", text: edit });
    const multi = "Applied multiple edits to a.ts";
    expect(classifyToolResult(answer(multi), undefined)).toEqual({
      kind: "multiedit",
      text: multi,
    });
  });

  it("takes a listing as a directory only from an LS call", () => {
    const tree = "- /repo/\n  - src/";
    expect(classifyToolResult(answer(tree), { name: "LS" }).kind).toBe("ls");
    expect(classifyToolResult(answer(tree), { name: "Bash" }).kind).toBe("text");
  });

  it("takes numbered lines as file content, with the path when a Read call asked", () => {
    const lines = "     1→const a = 1;";
    const read = { name: "Read", input: { file_path: "a.ts" } };
    expect(classifyToolResult(answer(lines), read)).toEqual({
      kind: "read",
      text: lines,
      filePath: "a.ts",
    });
    expect(classifyToolResult(answer(lines), { name: "Grep" })).toEqual({
      kind: "read",
      text: lines,
      filePath: undefined,
    });
    expect(classifyToolResult({ content: lines }, undefined).kind).toBe("text");
  });

  it("tells an empty result from plain text, and keeps the error flag", () => {
    expect(classifyToolResult(answer("  \n"), undefined)).toEqual({ kind: "empty" });
    expect(classifyToolResult(answer("boom", { is_error: true }), undefined)).toEqual({
      kind: "text",
      text: "boom",
      isError: true,
    });
  });
});

describe("withoutPasteTags", () => {
  it("keeps the pasted text and drops the tags around it", () => {
    const prompt =
      'see this:\n<pasted_content id="9bb4">\nthe log\n</pasted_content id="9bb4">\nthanks';
    expect(withoutPasteTags(prompt)).toBe("see this:\n\nthe log\n\nthanks");
  });

  it("leaves a prompt without pastes as it is", () => {
    expect(withoutPasteTags("plain <b>text</b>")).toBe("plain <b>text</b>");
  });
});
