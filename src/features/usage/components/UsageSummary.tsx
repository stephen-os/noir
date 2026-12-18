import type { UsageStats } from "@/platform/ipc";
import { Card } from "@/shared/ui/card";
import { formatTokens } from "@/shared/lib/format";
import { formatCost, perSession } from "../model";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold mt-0.5">{value}</p>
    </div>
  );
}

/** The range's totals: cost, sessions, tokens, and the token mix. */
export function UsageSummary({ stats }: { stats: UsageStats }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="p-4">
          <Stat label="Cost (at API prices)" value={formatCost(stats.total_cost)} />
        </Card>
        <Card className="p-4">
          <Stat label="Sessions" value={String(stats.total_sessions)} />
        </Card>
        <Card className="p-4">
          <Stat label="Tokens" value={formatTokens(stats.total_tokens)} />
        </Card>
        <Card className="p-4">
          <Stat
            label="Per session"
            value={formatCost(perSession(stats.total_cost, stats.total_sessions))}
          />
        </Card>
      </div>
      <Card className="p-4 grid grid-cols-2 md:grid-cols-4 gap-4">
        <Stat label="Input" value={formatTokens(stats.total_input_tokens)} />
        <Stat label="Output" value={formatTokens(stats.total_output_tokens)} />
        <Stat label="Cache writes" value={formatTokens(stats.total_cache_creation_tokens)} />
        <Stat label="Cache reads" value={formatTokens(stats.total_cache_read_tokens)} />
      </Card>
    </div>
  );
}
