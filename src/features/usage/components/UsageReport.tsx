import { Info } from "lucide-react";
import type { UsageStats } from "@/platform/ipc";
import { EmptyState } from "@/shared/components/EmptyState";
import { QueryState } from "@/shared/components/QueryState";
import { Button } from "@/shared/ui/button";
import { RANGE_LABELS, scopeNote, type Range } from "../model";
import { useUsage } from "../usage.queries";
import { DailyChart } from "./DailyChart";
import { ModelBreakdown } from "./ModelBreakdown";
import { ProjectBreakdown } from "./ProjectBreakdown";
import { UsageSummary } from "./UsageSummary";

/** Picks the range the report covers. */
export function RangePicker({ range, onChange }: { range: Range; onChange: (r: Range) => void }) {
  return (
    <div className="flex gap-1">
      {(Object.keys(RANGE_LABELS) as Range[]).map((r) => (
        <Button
          key={r}
          size="sm"
          variant={r === range ? "default" : "outline"}
          onClick={() => onChange(r)}
        >
          {RANGE_LABELS[r]}
        </Button>
      ))}
    </div>
  );
}

/**
 * Token use and its cost at API prices over a range: Claude Code on this computer,
 * from noir's usage record, with a note saying so.
 */
export function UsageReport({ range }: { range: Range }) {
  const usage = useUsage(range);
  return (
    <QueryState
      query={usage}
      errorTitle="Couldn't read your usage"
      loadingLabel="Reading your transcripts…"
    >
      {(stats) => <Report stats={stats} stale={usage.isPlaceholderData} />}
    </QueryState>
  );
}

/** The report itself; `stale` while it still shows the last range as the next one loads. */
function Report({ stats, stale }: { stats: UsageStats; stale: boolean }) {
  const note = (
    <p className="flex items-start gap-2 text-xs text-muted-foreground">
      <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
      {scopeNote(stats.tracked_since)}
    </p>
  );
  if (stats.total_tokens === 0) {
    return (
      <div className="space-y-4">
        {note}
        <EmptyState title="No usage" description="No Claude Code sessions in this range." />
      </div>
    );
  }
  return (
    <div className={stale ? "opacity-60 space-y-4" : "space-y-4"}>
      {note}
      <UsageSummary stats={stats} />
      <DailyChart days={stats.by_date} />
      <ModelBreakdown models={stats.by_model} />
      <ProjectBreakdown projects={stats.by_project} />
    </div>
  );
}
