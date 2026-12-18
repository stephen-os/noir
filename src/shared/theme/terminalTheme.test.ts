import { describe, expect, it } from "vitest";
import { clampTextSize, DEFAULT_TERMINAL_TEXT, terminalTextOptions } from "./terminalTheme";

describe("terminalTextOptions", () => {
  it("draws the defaults as cards always looked", () => {
    expect(terminalTextOptions(DEFAULT_TERMINAL_TEXT)).toEqual({
      fontFamily:
        '"JetBrains Mono", "Cascadia Code", "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
      fontSize: 13,
      lineHeight: 1.3,
      fontWeight: "normal",
    });
  });

  it("puts a chosen font first, with noir's fonts behind it", () => {
    const options = terminalTextOptions({ ...DEFAULT_TERMINAL_TEXT, font: ' Fira "Code" ' });
    expect(options.fontFamily).toMatch(/^"Fira Code", "JetBrains Mono", /);
  });

  it("maps spacing and weight, and draws a zoomed card at its own size", () => {
    const text = { font: "", size: 13, spacing: "relaxed", weight: "medium" } as const;
    expect(terminalTextOptions(text, 18)).toMatchObject({
      fontSize: 18,
      lineHeight: 1.5,
      fontWeight: "500",
    });
  });

  it("keeps sizes between 8 and 32", () => {
    expect(clampTextSize(4)).toBe(8);
    expect(clampTextSize(40)).toBe(32);
    expect(clampTextSize(14.6)).toBe(15);
  });
});
