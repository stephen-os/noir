import type { DailyUsage } from "@/platform/ipc";

export type Range = "7d" | "30d" | "all";

export const RANGE_LABELS: Record<Range, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  all: "All time",
};

/** A local calendar day as `YYYY-MM-DD` (not `toISOString`, which is UTC). */
export function localDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** `YYYY-MM-DD` as that local day (`new Date("2026-12-01")` would be UTC midnight). */
export function parseDay(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** What the Usage page covers, and since when. */
export function scopeNote(trackedSince: string | null | undefined): string {
  const since = trackedSince
    ? ` since ${parseDay(trackedSince).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })}`
    : "";
  return (
    `Local usage only: Claude Code on this computer, as noir has recorded it${since}. ` +
    "Conversations you delete still count. Use on other computers, in claude.ai or through the " +
    "API isn't included."
  );
}

/** The first local day a range covers: "Last 7 days" is today and the 6 before it. */
export function rangeStart(range: Range, today = new Date()): string | null {
  if (range === "all") return null;
  const days = range === "7d" ? 7 : 30;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1));
  return localDay(start);
}

/** A model id as people say it: `claude-opus-4-5-20251101` → `Opus 4.5`. */
export function modelLabel(model: string): string {
  const family = (name: string) => name[0].toUpperCase() + name.slice(1);
  const current = /^claude-(opus|sonnet|haiku|fable|mythos)-(\d+)(?:-(\d{1,2})(?=-|\[|$))?/.exec(
    model,
  );
  if (current) {
    const [, name, major, minor] = current;
    return `${family(name)} ${major}${minor ? `.${minor}` : ""}`;
  }
  const legacy = /^claude-(\d)(?:-(\d))?-(opus|sonnet|haiku)/.exec(model);
  if (legacy) {
    const [, major, minor, name] = legacy;
    return `${family(name)} ${major}${minor ? `.${minor}` : ""}`;
  }
  return model;
}

/** Costs arrive as `number | null`: specta types every f64 that way, since NaN serializes as null. */
export function formatCost(dollars: number | null): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    dollars ?? 0,
  );
}

export function formatTokens(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

/** Cost per session, or 0 with no sessions. */
export function perSession(cost: number | null, sessions: number): number {
  return sessions > 0 ? (cost ?? 0) / sessions : 0;
}

/** One bar per day, oldest first, sized against the most expensive day. */
export function chartBars(days: DailyUsage[]): (DailyUsage & { heightPercent: number })[] {
  const max = Math.max(0, ...days.map((d) => d.total_cost ?? 0));
  return [...days]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({ ...d, heightPercent: max > 0 ? ((d.total_cost ?? 0) / max) * 100 : 0 }));
}
