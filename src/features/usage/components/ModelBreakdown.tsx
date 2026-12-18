import type { ModelUsage } from "@/platform/ipc";
import { Section } from "@/shared/components/Section";
import { Badge } from "@/shared/ui/badge";
import { formatTokens } from "@/shared/lib/format";
import { formatCost, modelLabel } from "../model";

/** Cost and tokens per model. A model noir has no price for says so instead of $0. */
export function ModelBreakdown({ models }: { models: ModelUsage[] }) {
  return (
    <Section title="By model">
      {models.map((m) => (
        <div key={m.model} className="space-y-1.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Badge variant="outline" title={m.model}>
                {modelLabel(m.model)}
              </Badge>
              <span className="text-xs text-muted-foreground">
                {m.session_count} session{m.session_count === 1 ? "" : "s"}
              </span>
            </div>
            <span className="text-sm font-semibold">
              {m.priced ? formatCost(m.total_cost) : "No price known"}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2 text-xs text-muted-foreground">
            <span>Input {formatTokens(m.input_tokens)}</span>
            <span>Output {formatTokens(m.output_tokens)}</span>
            <span>Cache writes {formatTokens(m.cache_creation_tokens)}</span>
            <span>Cache reads {formatTokens(m.cache_read_tokens)}</span>
          </div>
        </div>
      ))}
    </Section>
  );
}
