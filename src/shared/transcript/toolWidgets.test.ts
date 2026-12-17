import { describe, expect, it } from "vitest";
import { failureShownUnderWidget, widgetShowsResult } from "./toolWidgets";

describe("widgetShowsResult", () => {
  it("knows the tools with their own widget, and every MCP tool", () => {
    expect(widgetShowsResult({ name: "Read", input: { file_path: "a.ts" } })).toBe(true);
    expect(widgetShowsResult({ name: "mcp__github__search", input: {} })).toBe(true);
    expect(widgetShowsResult({ name: "SomeNewTool", input: {} })).toBe(false);
    expect(widgetShowsResult(undefined)).toBe(false);
  });

  it("leaves the result to show when the input doesn't fit the widget", () => {
    expect(widgetShowsResult({ name: "Write", input: { file_path: "a.ts", content: "x" } })).toBe(
      true,
    );
    expect(widgetShowsResult({ name: "Write", input: { file_path: "a.ts", content: "" } })).toBe(
      false,
    );
    expect(widgetShowsResult({ name: "Bash", input: {} })).toBe(false);
  });
});

describe("failureShownUnderWidget", () => {
  const edit = { name: "Edit", input: { file_path: "a.ts" } };
  const failed = { tool_use_id: "t", is_error: true, content: "String to replace not found" };

  it("shows a failed result under a widget that draws only the call (#20)", () => {
    expect(failureShownUnderWidget(edit, failed)).toBe(true);
    expect(failureShownUnderWidget({ name: "mcp__github__search", input: {} }, failed)).toBe(true);
  });

  it("leaves results alone otherwise", () => {
    // It worked, so the widget alone tells the story.
    expect(failureShownUnderWidget(edit, { ...failed, is_error: false })).toBe(false);
    // The Bash widget draws its result, errors included.
    expect(failureShownUnderWidget({ name: "Bash", input: { command: "x" } }, failed)).toBe(false);
    // Without a widget the result has its own row.
    expect(failureShownUnderWidget({ name: "SomeNewTool", input: {} }, failed)).toBe(false);
    expect(failureShownUnderWidget(edit, undefined)).toBe(false);
  });
});
