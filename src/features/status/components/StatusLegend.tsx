import type { SessionStatus } from "@/platform/ipc";
import { StatusDot } from "@/shared/components/StatusDot";
import { countStatuses } from "../model";

/** How many sessions are active and need you. `compact` drops the words (floating widget). */
export function StatusLegend({
  sessions,
  compact = false,
}: {
  sessions: SessionStatus[];
  compact?: boolean;
}) {
  const { active, needsYou, total } = countStatuses(sessions);
  return (
    <span className="inline-flex items-center gap-3">
      <span className="inline-flex items-center gap-1" title={`${active} active`}>
        <StatusDot status="active" />
        {compact ? active : `${active} active`}
      </span>
      <span className="inline-flex items-center gap-1" title={`${needsYou} need you`}>
        <StatusDot status="needs-you" className="animate-none" />
        {compact ? needsYou : `${needsYou} need you`}
      </span>
      {!compact && <span>{total} total</span>}
    </span>
  );
}
