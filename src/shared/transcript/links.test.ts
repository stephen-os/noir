import { describe, expect, it } from "vitest";
import { detectLinks } from "./links";

describe("detectLinks", () => {
  it("gives bare localhost links http, every time", () => {
    const links = detectLinks("api on localhost:3000, web on localhost:5173/app");
    expect(links.map((l) => [l.fullUrl, l.isLocalhost])).toEqual([
      ["http://localhost:3000", true],
      ["http://localhost:5173/app", true],
    ]);
  });

  it("gives other bare hosts https", () => {
    expect(detectLinks("see docs.anthropic.com/en")[0]).toMatchObject({
      fullUrl: "https://docs.anthropic.com/en",
      isLocalhost: false,
    });
  });
});
