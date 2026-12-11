import type { SessionStatus } from "@/platform/ipc";
import { StatusDot } from "@/shared/components/StatusDot";
import { relativeTime } from "@/shared/lib/format";
import { baseName } from "@/shared/lib/paths";
import { statusOf } from "../model";

const STATE_LABEL = {
  "needs-you": "needs you",
  "your-turn": "your turn",
  active: "active",
  idle: "idle",
} as const;

/** Every session as a row: state, title, project folder, last activity. Clicking one calls `onJump`. */
export function StatusList({
  sessions,
  onJump,
}: {
  sessions: SessionStatus[];
  onJump: (session: SessionStatus) => void;
}) {
  return (
    <ul className="space-y-2">
      {sessions.map((s) => {
        const status = statusOf(s);
        return (
          <li key={s.session_id}>
            <button
              onClick={() => onJump(s)}
              title="Jump to this session's card"
              className="w-full flex items-center gap-3 rounded-lg border border-border/50 bg-card px-3 py-2 text-left hover:border-primary/50 hover:bg-accent/50"
            >
              <span className="flex items-center gap-1.5 shrink-0 w-20">
                <StatusDot status={status} className="h-2.5 w-2.5" />
                <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  {STATE_LABEL[status]}
                </span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{s.title}</span>
                <span
                  className="block truncate text-xs text-muted-foreground"
                  title={s.project_path}
                >
                  {baseName(s.project_path)}
                </span>
              </span>
              <span className="text-right text-xs text-muted-foreground shrink-0">
                <span className="block">{relativeTime(s.last_modified_ms)}</span>
                <span className="block">{s.message_count} msgs</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
