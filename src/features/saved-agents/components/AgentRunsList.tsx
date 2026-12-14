import type { AgentRun } from "@/platform/ipc";
import { cn } from "@/shared/lib/utils";
import { Badge } from "@/shared/ui/badge";
import { STATUS_LABELS, formatDuration, parseDbTime, runDuration } from "../model";
import { AgentIcon } from "./AgentIcon";

/** Recent runs, newest first. Clicking one opens its output. */
export function AgentRunsList({
  runs,
  onOpen,
}: {
  runs: AgentRun[];
  onOpen: (run: AgentRun) => void;
}) {
  return (
    <div className="divide-y divide-border">
      {runs.map((run) => {
        const duration = runDuration(run);
        return (
          <button
            key={run.id}
            onClick={() => onOpen(run)}
            className="w-full flex items-center gap-3 py-2 px-1 text-left hover:bg-accent/50 rounded"
          >
            <AgentIcon name={run.agent_icon} className="h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{run.agent_name}</p>
              <p className="text-xs text-muted-foreground truncate">{run.task}</p>
            </div>
            <div className="text-right shrink-0 space-y-0.5">
              <Badge
                variant="outline"
                className={cn(
                  "text-xs",
                  run.status === "running" && "text-success",
                  run.status === "failed" && "text-destructive",
                )}
              >
                {STATUS_LABELS[run.status] ?? run.status}
              </Badge>
              <p className="text-xs text-muted-foreground">
                {parseDbTime(run.created_at).toLocaleString()}
                {duration !== null && ` · ${formatDuration(duration)}`}
              </p>
            </div>
          </button>
        );
      })}
    </div>
  );
}
