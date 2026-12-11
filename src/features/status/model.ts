import type { SessionStatus } from "@/platform/ipc";
import type { AgentStatus } from "@/shared/components/StatusDot";

/** One state per session: needing you wins over active, active over idle. */
export function statusOf(session: SessionStatus): AgentStatus {
  if (session.attention) return "needs-you";
  return session.state === "active" ? "active" : "idle";
}

export interface StatusCounts {
  active: number;
  needsYou: number;
  total: number;
}

/** How many sessions are active and how many need you (a session can be both). */
export function countStatuses(sessions: SessionStatus[]): StatusCounts {
  return {
    active: sessions.filter((s) => s.state === "active").length,
    needsYou: sessions.filter((s) => s.attention).length,
    total: sessions.length,
  };
}
