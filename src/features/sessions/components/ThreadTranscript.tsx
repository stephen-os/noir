import { useMemo, useRef, useState } from "react";
import { Layers, SquareTerminal, Trash2, X } from "lucide-react";
import type { Session } from "@/platform/ipc";
import { InlineError } from "@/shared/components/InlineError";
import { InlineRename } from "@/shared/components/InlineRename";
import { QueryState } from "@/shared/components/QueryState";
import { ViewLayout } from "@/shared/components/ViewLayout";
import { useConfirm } from "@/shared/hooks/useConfirm";
import {
  JumpToBottom,
  SearchPanel,
  TranscriptRows,
  indexTranscript,
  useTranscriptSearch,
  visibleMessages,
  type TranscriptRowsControl,
} from "@/shared/transcript";
import { Button } from "@/shared/ui/button";
import { sessionTitle } from "@/shared/lib/session";
import { toTranscript } from "../model";
import { useSessionHistory } from "../sessions.queries";
import type { TrimActions } from "../context";
import { setThreadMode, useSessions } from "../sessions.store";
import { ThreadContext } from "./ThreadContext";

/**
 * A session's whole conversation, rendered with the shared transcript widgets,
 * with buttons to resume it in an agent card, delete it or close it; click the
 * name to rename it, and Ctrl+F to search it. Only the rows on screen are
 * rendered, so long sessions stay fast. Context switches to what it sends the
 * model each turn, where it can be trimmed; that stays on as you switch sessions.
 */
export function ThreadTranscript({
  session,
  onResume,
  onClose,
  onRename,
  onDelete,
  error,
  trimActions,
}: {
  session: Session;
  onResume: () => void;
  onClose: () => void;
  onRename: (title: string) => void;
  /** Called once you've confirmed. */
  onDelete: () => void;
  /** A rename or delete that failed. */
  error?: Error | null;
  /** What a saved trimmed copy can do next. */
  trimActions: TrimActions;
}) {
  const [renaming, setRenaming] = useState(false);
  const showContext = useSessions((s) => s.mode === "context");
  const [confirm, confirmDialog] = useConfirm();
  const history = useSessionHistory(session);
  const messages = useMemo(() => toTranscript(history.data ?? []), [history.data]);
  const transcript = useMemo(() => indexTranscript(messages), [messages]);
  const visible = useMemo(() => visibleMessages(messages, transcript), [messages, transcript]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const rowsRef = useRef<TranscriptRowsControl>(null);
  const search = useTranscriptSearch(visible, transcript, scrollRef, rowsRef);

  return (
    <ViewLayout
      aside={
        search.open &&
        !showContext && (
          <SearchPanel
            inputRef={search.inputRef}
            term={search.term}
            onTermChange={search.setTerm}
            hits={search.hits}
            current={search.current}
            onGoTo={search.goTo}
            onClose={search.close}
          />
        )
      }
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
          <Button
            size="sm"
            variant={showContext ? "secondary" : "ghost"}
            onClick={() => setThreadMode(showContext ? "transcript" : "context")}
            title="What this conversation sends the model each turn"
            aria-pressed={showContext}
          >
            <Layers size={14} className="mr-1" /> Context
          </Button>
          <Button size="sm" variant="outline" onClick={onResume} title="Resume in a new card">
            <SquareTerminal size={14} className="mr-1" /> Resume
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 hover:text-destructive"
            title="Delete this conversation"
            onClick={() =>
              confirm({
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
      <InlineError error={error} />
      {showContext ? (
        <ThreadContext session={session} actions={trimActions} />
      ) : (
        <QueryState
          query={history}
          errorTitle="Couldn't read this session"
          isEmpty={() => visible.length === 0}
          empty={{ title: "No messages in this session" }}
        >
          {() => (
            <>
              <TranscriptRows
                messages={visible}
                index={transcript}
                scrollRef={scrollRef}
                startAtBottom
                control={rowsRef}
                reveal={search.reveal}
              />
              <JumpToBottom
                scrollRef={scrollRef}
                onJump={() => rowsRef.current?.scrollToRow(visible.length - 1, "end")}
              />
            </>
          )}
        </QueryState>
      )}
      {confirmDialog}
    </ViewLayout>
  );
}
