import { describe, expect, it } from "vitest";
import type { DailyUsage } from "@/platform/ipc";
import {
  chartBars,
  formatTokens,
  localDay,
  modelLabel,
  perSession,
  rangeStart,
  scopeNote,
} from "./model";

describe("dates", () => {
  it("uses the local calendar day, not UTC", () => {
    expect(localDay(new Date(2026, 0, 5, 23, 30))).toBe("2026-01-05");
  });

  it("counts today as the first day of a range", () => {
    const today = new Date(2026, 11, 13, 9, 0);
    expect(rangeStart("7d", today)).toBe("2026-12-07");
    expect(rangeStart("30d", today)).toBe("2026-11-14");
    expect(rangeStart("all", today)).toBeNull();
  });
});

describe("modelLabel", () => {
  it("names current, dated and older model ids", () => {
    expect(modelLabel("claude-opus-5-5")).toBe("Opus 5.5");
    expect(modelLabel("claude-opus-4-5-20251101")).toBe("Opus 4.5");
    expect(modelLabel("claude-opus-4-20250514")).toBe("Opus 4");
    expect(modelLabel("claude-sonnet-5")).toBe("Sonnet 5");
    expect(modelLabel("claude-fable-5-2[1m]")).toBe("Fable 5.2");
    expect(modelLabel("claude-3-5-sonnet-20241022")).toBe("Sonnet 3.5");
    expect(modelLabel("<synthetic>")).toBe("<synthetic>");
  });
});

describe("numbers", () => {
  it("never divides by zero", () => {
    expect(perSession(5, 0)).toBe(0);
    expect(perSession(6, 3)).toBe(2);
  });

  it("abbreviates token counts", () => {
    expect(formatTokens(950)).toBe("950");
    expect(formatTokens(12_345)).toBe("12.3K");
    expect(formatTokens(745_446_551)).toBe("745.45M");
  });

  it("sizes bars against the most expensive day, oldest first", () => {
    const day = (date: string, total_cost: number) =>
      ({ date, total_cost, total_tokens: 0, models_used: [] }) as DailyUsage;
    const bars = chartBars([day("2026-12-02", 10), day("2026-12-01", 5)]);
    expect(bars.map((b) => [b.date, b.heightPercent])).toEqual([
      ["2026-12-01", 50],
      ["2026-12-02", 100],
    ]);
    expect(chartBars([day("2026-12-01", 0)])[0].heightPercent).toBe(0);
  });
});

describe("scopeNote", () => {
  it("says the usage is local, and since when", () => {
    const note = scopeNote("2026-12-09");
    expect(note).toContain("Local usage only");
    expect(note).toContain("since Dec 9, 2026");
    expect(note).toContain("Conversations you delete still count");
    expect(scopeNote(null)).not.toContain("since");
  });
});
