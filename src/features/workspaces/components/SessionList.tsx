import { MessageSquare, Plus } from "lucide-react";
import type { Project, Session } from "@/platform/ipc";
import { InlineRename } from "@/shared/components/InlineRename";
import { cn } from "@/shared/lib/utils";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/shared/ui/context-menu";
import { useProjectSessions } from "../workspaces.queries";

export interface SessionActions {
  /** Single click (open the thread) and double-click (resume it in a card). */
  clicks: (session: Session) => { onClick: () => void; onDoubleClick: () => void };
  onOpen: (session: Session) => void;
  onResume: (session: Session) => void;
  onStartRename: (session: Session) => void;
  onRename: (session: Session, title: string) => void;
  onDelete: (session: Session) => void;
}

/** What a session is called in the list: the name you gave it, else its first message. */
export function sessionLabel(session: Session): string {
  return session.title || session.first_message || session.id.slice(0, 8);
}

/**
 * A project's sessions under its expanded row, each with a right-click menu,
 * then a "New thread" row. Shows loading, a failed read and an empty project as such.
 */
export function SessionList({
  project,
  activeSessionId,
  renamingId,
  onRenameDone,
  actions,
  onNewThread,
}: {
  project: Project;
  activeSessionId?: string;
  /** The session whose name is being edited. */
  renamingId?: string;
  onRenameDone: () => void;
  actions: SessionActions;
  /** Omitted when the folder is gone. */
  onNewThread?: () => void;
}) {
  const sessions = useProjectSessions(project);

  return (
    <>
      {sessions.isPending ? (
        <Hint>Loading…</Hint>
      ) : sessions.isError ? (
        <Hint error>Couldn&apos;t read the sessions: {sessions.error.message}</Hint>
      ) : sessions.data.length === 0 ? (
        <Hint>No sessions.</Hint>
      ) : (
        sessions.data.map((s) => (
          <ContextMenu key={s.id}>
            <ContextMenuTrigger asChild>
              <div
                className={cn(
                  "flex items-center gap-1.5 px-2 py-1 rounded-md text-xs hover:bg-accent/50",
                  activeSessionId === s.id ? "bg-accent text-foreground" : "text-muted-foreground",
                )}
              >
                <MessageSquare size={11} className="shrink-0" />
                {renamingId === s.id ? (
                  <InlineRename
                    value={sessionLabel(s)}
                    editing
                    onSave={(title) => actions.onRename(s, title)}
                    onDone={onRenameDone}
                  />
                ) : (
                  <button
                    {...actions.clicks(s)}
                    title={`${s.id}\n(double-click: resume in a card; right-click: more)`}
                    className="flex-1 min-w-0 truncate text-left"
                  >
                    {sessionLabel(s)}
                  </button>
                )}
              </div>
            </ContextMenuTrigger>
            <ContextMenuContent>
              <ContextMenuItem onSelect={() => actions.onOpen(s)}>Open</ContextMenuItem>
              <ContextMenuItem onSelect={() => actions.onResume(s)}>
                Resume in a card
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => actions.onStartRename(s)}>Rename</ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem destructive onSelect={() => actions.onDelete(s)}>
                Delete…
              </ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>
        ))
      )}
      {onNewThread && (
        <button
          onClick={onNewThread}
          className="w-full flex items-center gap-1.5 px-2 py-1 rounded-md text-xs text-left text-muted-foreground hover:bg-accent/50 hover:text-foreground"
        >
          <Plus size={11} className="shrink-0" /> New thread
        </button>
      )}
    </>
  );
}

function Hint({ children, error = false }: { children: React.ReactNode; error?: boolean }) {
  return (
    <div className={cn("px-2 py-1 text-xs", error ? "text-destructive" : "text-muted-foreground")}>
      {children}
    </div>
  );
}
