import type { DailyUsage } from "@/platform/ipc";
import { Section } from "@/shared/components/Section";
import { chartBars, formatCost, formatTokens } from "../model";

/** Parses `YYYY-MM-DD` as a local day (`new Date("2026-12-01")` would be UTC midnight). */
const dayOf = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** Cost per day as bars; hover a bar for its numbers. */
export function DailyChart({ days }: { days: DailyUsage[] }) {
  const bars = chartBars(days);
  const max = Math.max(0, ...days.map((d) => d.total_cost ?? 0));
  return (
    <Section title="By day">
      <div className="relative pl-14">
        <div className="absolute left-0 top-0 bottom-0 flex flex-col justify-between text-xs text-muted-foreground">
          <span>{formatCost(max)}</span>
          <span>{formatCost(max / 2)}</span>
          <span>{formatCost(0)}</span>
        </div>
        <div className="flex items-end gap-1 h-48 border-l border-b border-border pl-2">
          {bars.map((day) => {
            const date = dayOf(day.date);
            return (
              <div
                key={day.date}
                className="group relative flex-1 h-full flex flex-col justify-end"
                title={[
                  date.toLocaleDateString(undefined, {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                  }),
                  formatCost(day.total_cost),
                  `${formatTokens(day.total_tokens)} tokens`,
                ].join("\n")}
              >
                <div
                  className="w-full rounded-t bg-primary group-hover:opacity-80"
                  style={{ height: `${day.heightPercent}%` }}
                />
              </div>
            );
          })}
        </div>
        <div className="flex gap-1 pl-2 pt-1 text-[10px] text-muted-foreground">
          {bars.map((day) => (
            <span key={day.date} className="flex-1 text-center truncate">
              {dayOf(day.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
            </span>
          ))}
        </div>
      </div>
    </Section>
  );
}
