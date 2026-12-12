import { useMemo, useRef, useState } from "react";
import { SquareTerminal, Trash2, X } from "lucide-react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { Session } from "@/platform/ipc";
import { ConfirmDialog, type Confirmation } from "@/shared/components/ConfirmDialog";
import { EmptyState } from "@/shared/components/EmptyState";
import { ErrorState } from "@/shared/components/ErrorState";
import { InlineRename } from "@/shared/components/InlineRename";
import { LoadingState } from "@/shared/components/LoadingState";
import { ViewLayout } from "@/shared/components/ViewLayout";
import { StreamMessage, indexTranscript, visibleMessages } from "@/shared/transcript";
import { Button } from "@/shared/ui/button";
import { sessionTitle, toTranscript } from "../model";
import { useSessionHistory } from "../sessions.queries";

/**
 * A session's whole conversation, rendered with the shared transcript widgets,
 * with buttons to resume it in an agent card, delete it or close it; click the
 * name to rename it. Only the rows on screen are rendered, so long sessions stay
 * fast.
 */
export function ThreadTranscript({
  session,
  onResume,
  onClose,
  onRename,
  onDelete,
  error,
}: {
  session: Session;
  onResume: () => void;
  onClose: () => void;
  onRename: (title: string) => void;
  /** Called once you've confirmed. */
  onDelete: () => void;
  /** A rename or delete that failed. */
  error?: Error | null;
}) {
  const [renaming, setRenaming] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const history = useSessionHistory(session);
  const messages = useMemo(() => toTranscript(history.data ?? []), [history.data]);
  const transcript = useMemo(() => indexTranscript(messages), [messages]);
  const visible = useMemo(() => visibleMessages(messages, transcript), [messages, transcript]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const rows = useVirtualizer({
    count: visible.length,
    getScrollElement: () => scrollRef.current,
    getItemKey: (i) => visible[i].uuid ?? i,
    estimateSize: () => 120,
    overscan: 6,
  });

  return (
    <ViewLayout
      title={
        renaming ? (
          <InlineRename
            value={sessionTitle(session)}
            editing
            onSave={onRename}
            onDone={() => setRenaming(false)}
            className="w-full"
          />
        ) : (
          <button onClick={() => setRenaming(true)} title="Rename" className="max-w-full truncate">
            {sessionTitle(session)}
          </button>
        )
      }
      description={session.project_path}
      scrollRef={scrollRef}
      actions={
        <>
          <Button size="sm" variant="outline" onClick={onResume} title="Resume in a new card">
            <SquareTerminal size={14} className="mr-1" /> Resume
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 hover:text-destructive"
            title="Delete this conversation"
            onClick={() =>
              setConfirmation({
                title: "Delete conversation?",
                description: `“${sessionTitle(session)}” will be permanently removed. This can’t be undone.`,
                confirmLabel: "Delete conversation",
                onConfirm: onDelete,
              })
            }
          >
            <Trash2 size={14} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={onClose}
            title="Close this conversation"
          >
            <X size={14} />
          </Button>
        </>
      }
    >
      {error && <p className="text-xs text-destructive">{error.message}</p>}
      {history.isPending ? (
        <LoadingState />
      ) : history.isError ? (
        <ErrorState
          title="Couldn't read this session"
          error={history.error}
          onRetry={() => void history.refetch()}
        />
      ) : visible.length === 0 ? (
        <EmptyState title="No messages in this session" />
      ) : (
        <div className="relative w-full" style={{ height: rows.getTotalSize() }}>
          {rows.getVirtualItems().map((row) => (
            <div
              key={row.key}
              data-index={row.index}
              ref={rows.measureElement}
              className="absolute inset-x-0 pb-3"
              style={{ top: row.start }}
            >
              <StreamMessage message={visible[row.index]} transcript={transcript} />
            </div>
          ))}
        </div>
      )}
      <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </ViewLayout>
  );
}
