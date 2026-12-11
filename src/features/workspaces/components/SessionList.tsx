import type { ButtonHTMLAttributes } from "react";
import { MessageSquare, Trash2 } from "lucide-react";
import type { Project, Session } from "@/platform/ipc";
import { cn } from "@/shared/lib/utils";
import { useProjectSessions } from "../workspaces.queries";

type SessionButtonProps = Pick<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "onClick" | "onDoubleClick" | "title"
>;

/**
 * A project's sessions, under its expanded row in the panel or the manager.
 * Shows loading, a failed read and an empty project as such.
 */
export function SessionList({
  project,
  activeSessionId,
  sessionProps,
  onDelete,
  deletingId,
}: {
  project: Project;
  activeSessionId?: string;
  /** What clicking a session does (open it, resume it). */
  sessionProps?: (session: Session) => SessionButtonProps;
  /** When set, each session gets a delete button. */
  onDelete?: (session: Session) => void;
  /** The session being deleted, whose button is disabled. */
  deletingId?: string;
}) {
  const sessions = useProjectSessions(project);

  if (sessions.isPending) return <Hint>Loading…</Hint>;
  if (sessions.isError) {
    return <Hint error>Couldn't read the sessions: {sessions.error.message}</Hint>;
  }
  if (sessions.data.length === 0) return <Hint>No sessions.</Hint>;

  return sessions.data.map((s) => (
    <div key={s.id} className="group/s flex items-center rounded-md hover:bg-accent/50">
      <button
        {...sessionProps?.(s)}
        className={cn(
          "flex-1 min-w-0 flex items-center gap-1.5 px-2 py-1 rounded-md text-xs text-left",
          activeSessionId === s.id ? "bg-accent text-foreground" : "text-muted-foreground",
        )}
      >
        <MessageSquare size={11} className="shrink-0" />
        <span className="truncate">{s.first_message || s.id.slice(0, 8)}</span>
      </button>
      {onDelete && (
        <button
          onClick={() => onDelete(s)}
          disabled={deletingId === s.id}
          title="Delete conversation (permanent)"
          className="p-1 rounded opacity-0 group-hover/s:opacity-100 hover:bg-accent text-muted-foreground hover:text-destructive disabled:opacity-50"
        >
          <Trash2 size={12} />
        </button>
      )}
    </div>
  ));
}

function Hint({ children, error = false }: { children: React.ReactNode; error?: boolean }) {
  return (
    <div className={cn("px-2 py-1 text-xs", error ? "text-destructive" : "text-muted-foreground")}>
      {children}
    </div>
  );
}
