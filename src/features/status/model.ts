import type { SessionStatus } from "@/platform/ipc";
import type { AgentStatus } from "@/shared/components/StatusDot";

/**
 * One state per session. What the hooks report wins (blocked on you, your turn,
 * working); without a report, the transcript's last write says active or idle.
 */
export function statusOf(session: SessionStatus): AgentStatus {
  if (session.activity === "needs-you") return "needs-you";
  if (session.activity === "your-turn") return "your-turn";
  if (session.activity === "working") return "active";
  return session.state === "active" ? "active" : "idle";
}

export interface StatusCounts {
  active: number;
  needsYou: number;
  yourTurn: number;
  total: number;
}

export function countStatuses(sessions: SessionStatus[]): StatusCounts {
  const statuses = sessions.map(statusOf);
  const count = (status: AgentStatus) => statuses.filter((s) => s === status).length;
  return {
    active: count("active"),
    needsYou: count("needs-you"),
    yourTurn: count("your-turn"),
    total: sessions.length,
  };
}
