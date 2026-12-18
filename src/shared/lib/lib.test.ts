import { describe, expect, it } from "vitest";
import { formatTokens, relativeTime } from "./format";
import { baseName, pathKey } from "./paths";

describe("pathKey", () => {
  it("matches a path regardless of case, slashes and a trailing separator", () => {
    expect(pathKey("C:\\Dev\\noir\\")).toBe(pathKey("c:/dev/noir"));
  });

  it("keeps different folders apart", () => {
    expect(pathKey("C:\\dev\\noir")).not.toBe(pathKey("C:\\dev\\noir2"));
  });
});

describe("baseName", () => {
  it("takes the last segment of a Windows path", () => {
    expect(baseName("C:\\Users\\NoirDev\\dev\\demo-app")).toBe("demo-app");
  });

  it("ignores a trailing separator and handles forward slashes", () => {
    expect(baseName("C:/dev/noir/")).toBe("noir");
  });

  it("gives the input back when it has no segments", () => {
    expect(baseName("\\")).toBe("\\");
  });
});

describe("relativeTime", () => {
  const now = 1_000_000_000;
  it.each([
    [now - 5_000, "5s ago"],
    [now - 3 * 60_000, "3m ago"],
    [now - 2 * 3_600_000, "2h ago"],
    [now - 5 * 86_400_000, "5d ago"],
    [now + 10_000, "0s ago"],
  ])("formats %d", (ms, expected) => {
    expect(relativeTime(ms, now)).toBe(expected);
  });
});

describe("formatTokens", () => {
  it("abbreviates token counts", () => {
    expect(formatTokens(950)).toBe("950");
    expect(formatTokens(12_345)).toBe("12.3K");
    expect(formatTokens(745_446_551)).toBe("745.45M");
  });
});
