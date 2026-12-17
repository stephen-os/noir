import { useState } from "react";
import { MessageSquare, Plus } from "lucide-react";
import type { Project, Session } from "@/platform/ipc";
import { InlineError } from "@/shared/components/InlineError";
import { InlineRename } from "@/shared/components/InlineRename";
import { useClickOrDoubleClick } from "@/shared/hooks/useClickOrDoubleClick";
import { useConfirm } from "@/shared/hooks/useConfirm";
import { sessionTitle } from "@/shared/lib/session";
import { cn } from "@/shared/lib/utils";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/shared/ui/context-menu";
import { useDeleteSession, useProjectSessions, useRenameSession } from "../sessions.queries";

/**
 * A project's sessions under its expanded row, then a "New thread" row. A
 * click opens a session and a double-click resumes it; its right-click menu
 * also renames and deletes it. Shows loading, a failed read and an empty
 * project as such.
 */
export function SessionList({
  project,
  activeSessionId,
  onOpen,
  onResume,
  onNewThread,
  onDeleted,
}: {
  project: Project;
  activeSessionId?: string;
  onOpen: (session: Session) => void;
  onResume: (session: Session) => void;
  /** Omitted when the folder is gone. */
  onNewThread?: () => void;
  onDeleted?: (sessionId: string) => void;
}) {
  const sessions = useProjectSessions(project);
  const [renamingId, setRenamingId] = useState<string>();
  const [confirm, confirmDialog] = useConfirm();
  const clicks = useClickOrDoubleClick();
  const rename = useRenameSession();
  const remove = useDeleteSession();

  const confirmDelete = (s: Session) =>
    confirm({
      title: "Delete conversation?",
      description: `“${sessionTitle(s)}” will be permanently removed. This can’t be undone.`,
      confirmLabel: "Delete conversation",
      onConfirm: () =>
        remove.mutate(
          { projectId: s.project_id, sessionId: s.id },
          { onSuccess: () => onDeleted?.(s.id) },
        ),
    });

  return (
    <>
      <InlineError error={rename.error ?? remove.error} className="px-2 py-1" />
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
                    value={sessionTitle(s)}
                    editing
                    onSave={(title) =>
                      rename.mutate({ projectId: s.project_id, sessionId: s.id, title })
                    }
                    onDone={() => setRenamingId(undefined)}
                  />
                ) : (
                  <button
                    {...clicks(
                      `session:${s.id}`,
                      () => onOpen(s),
                      () => onResume(s),
                    )}
                    title={`${s.id}\n(double-click: resume in a card; right-click: more)`}
                    className="flex-1 min-w-0 truncate text-left"
                  >
                    {sessionTitle(s)}
                  </button>
                )}
              </div>
            </ContextMenuTrigger>
            <ContextMenuContent>
              <ContextMenuItem onSelect={() => onOpen(s)}>Open</ContextMenuItem>
              <ContextMenuItem onSelect={() => onResume(s)}>Resume in a card</ContextMenuItem>
              <ContextMenuItem onSelect={() => setRenamingId(s.id)}>Rename</ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem destructive onSelect={() => confirmDelete(s)}>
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
      {confirmDialog}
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
