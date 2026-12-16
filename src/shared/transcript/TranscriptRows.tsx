import { useEffect, useImperativeHandle, useRef, useState, type Ref, type RefObject } from "react";
import { useVirtualizer, type ScrollToOptions } from "@tanstack/react-virtual";
import type { TranscriptIndex } from "./model";
import { RevealContext } from "./reveal";
import { StreamMessage } from "./StreamMessage";
import type { ClaudeStreamMessage } from "./types";

/** Scrolls the rows from outside: the rows are virtualized, so setting `scrollTop` can't reach a row. */
export interface TranscriptRowsControl {
  scrollToRow: (row: number, align: ScrollToOptions["align"]) => void;
}

/**
 * A transcript's visible messages as rows, rendering only those on screen so
 * long transcripts stay fast. `scrollRef` is the element that scrolls them.
 * With `follow`, it keeps to the newest row while you're at the bottom; with
 * `startAtBottom`, it opens on the newest row. `reveal` opens the collapsed
 * widgets holding a search term in one row (see `useRevealed`).
 */
export function TranscriptRows({
  messages,
  index,
  scrollRef,
  follow = false,
  startAtBottom = false,
  control,
  reveal,
}: {
  messages: ClaudeStreamMessage[];
  index: TranscriptIndex;
  scrollRef: RefObject<HTMLDivElement | null>;
  follow?: boolean;
  startAtBottom?: boolean;
  control?: Ref<TranscriptRowsControl>;
  reveal?: { row: number; term: string } | null;
}) {
  // Where the rows start inside the scrolling element. Whatever sits above them
  // there (a run's form) shifts every row; without it, following the newest row
  // stopped that far short of the bottom.
  const listRef = useRef<HTMLDivElement>(null);
  const [scrollMargin, setScrollMargin] = useState(0);
  useEffect(() => {
    const list = listRef.current;
    const el = scrollRef.current;
    if (!list || !el) return;
    const measure = () =>
      setScrollMargin(
        list.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop,
      );
    const observer = new ResizeObserver(measure);
    observer.observe(el.firstElementChild ?? el);
    return () => observer.disconnect();
  }, [scrollRef]);

  const rows = useVirtualizer({
    count: messages.length,
    getScrollElement: () => scrollRef.current,
    getItemKey: (i) => messages[i].uuid ?? i,
    estimateSize: () => 120,
    overscan: 6,
    scrollMargin,
  });

  useImperativeHandle(control, () => ({
    scrollToRow: (row, align) => rows.scrollToIndex(row, { align }),
  }));

  useEffect(() => {
    if (startAtBottom && messages.length > 0) {
      rows.scrollToIndex(messages.length - 1, { align: "end" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on mount; `follow` handles later rows
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!follow || !el || messages.length === 0) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 200;
    if (nearBottom) rows.scrollToIndex(messages.length - 1, { align: "end" });
  }, [follow, messages.length, rows, scrollRef]);

  return (
    <div ref={listRef} className="relative w-full" style={{ height: rows.getTotalSize() }}>
      {rows.getVirtualItems().map((row) => (
        <div
          key={row.key}
          data-index={row.index}
          ref={rows.measureElement}
          className="absolute inset-x-0 pb-3"
          style={{ top: row.start - scrollMargin }}
        >
          <RevealContext.Provider value={reveal?.row === row.index ? reveal.term : ""}>
            <StreamMessage message={messages[row.index]} transcript={index} />
          </RevealContext.Provider>
        </div>
      ))}
    </div>
  );
}
