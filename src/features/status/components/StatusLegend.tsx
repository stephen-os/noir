import type { SessionStatus } from "@/platform/ipc";
import { StatusDot } from "@/shared/components/StatusDot";
import { countStatuses } from "../model";

/** Counts of active, blocked and your-turn sessions. `compact` drops the words (floating widget). */
export function StatusLegend({
  sessions,
  compact = false,
}: {
  sessions: SessionStatus[];
  compact?: boolean;
}) {
  const { active, needsYou, yourTurn, total } = countStatuses(sessions);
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
      <span className="inline-flex items-center gap-1" title={`${yourTurn} your turn`}>
        <StatusDot status="your-turn" />
        {compact ? yourTurn : `${yourTurn} your turn`}
      </span>
      {!compact && <span>{total} total</span>}
    </span>
  );
}
