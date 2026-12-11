import { useMemo, useRef } from "react";
import { SquareTerminal, X } from "lucide-react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { Session } from "@/platform/ipc";
import { EmptyState } from "@/shared/components/EmptyState";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingState } from "@/shared/components/LoadingState";
import { ViewLayout } from "@/shared/components/ViewLayout";
import { StreamMessage, indexTranscript, visibleMessages } from "@/shared/transcript";
import { Button } from "@/shared/ui/button";
import { sessionTitle, toTranscript } from "../model";
import { useSessionHistory } from "../sessions.queries";

/**
 * A session's whole conversation, rendered with the shared transcript widgets,
 * with buttons to resume it in an agent card or close it. Only the rows on screen are
 * rendered, so long sessions stay fast.
 */
export function ThreadTranscript({
  session,
  onResume,
  onClose,
}: {
  session: Session;
  onResume: () => void;
  onClose: () => void;
}) {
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
      title={sessionTitle(session)}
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
            className="h-7 w-7"
            onClick={onClose}
            title="Close this conversation"
          >
            <X size={14} />
          </Button>
        </>
      }
    >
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
    </ViewLayout>
  );
}
