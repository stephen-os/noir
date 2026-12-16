import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { isFindKey } from "@/shared/lib/keys";
import type { TranscriptIndex } from "./model";
import { searchTranscript, type SearchHit } from "./search";
import type { TranscriptRowsControl } from "./TranscriptRows";
import type { ClaudeStreamMessage } from "./types";
import { useSearchHighlights } from "./useSearchHighlights";

/**
 * Search over a transcript's rows for `SearchPanel`: Ctrl+F opens it (or selects
 * the term when it's open), the hits follow the term as you type, and the hit
 * you go to is highlighted, revealed and scrolled to.
 */
export function useTranscriptSearch(
  rows: ClaudeStreamMessage[],
  index: TranscriptIndex,
  scrollRef: RefObject<HTMLElement | null>,
  rowsRef: RefObject<TranscriptRowsControl | null>,
) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const query = useDebounce(term, 150);
  const hits = useMemo(
    () => (open ? searchTranscript(rows, index, query) : []),
    [open, rows, index, query],
  );
  // The hit you went to belongs to its term: a new term starts with none.
  const [picked, setPicked] = useState({ query: "", hit: -1 });
  const current = picked.query === query ? picked.hit : -1;
  const hit: SearchHit | undefined = hits[current];
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isFindKey(e)) return;
      setOpen(true);
      inputRef.current?.select();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useSearchHighlights(scrollRef, rowsRef, open ? query : "", hit);

  return {
    open,
    inputRef,
    term,
    setTerm,
    hits,
    current,
    goTo: (i: number) => setPicked({ query, hit: i }),
    close: () => {
      setOpen(false);
      setPicked({ query: "", hit: -1 });
    },
    /** For `TranscriptRows`: the row to open collapsed widgets in. */
    reveal: hit ? { row: hit.row, term: query } : null,
  };
}
