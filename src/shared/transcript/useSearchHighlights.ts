import { useEffect, type RefObject } from "react";
import type { SearchHit } from "./search";
import type { TranscriptRowsControl } from "./TranscriptRows";

/** Highlight names, styled with `::highlight()` in styles.css. */
const ALL = "noir-search";
const CURRENT = "noir-search-current";

/**
 * Paints every match of `term` in the rows rendered under `root`, and the
 * current hit more strongly, with the CSS Custom Highlight API, so no widget has
 * to know about search. Repaints as rows scroll in and widgets open. When the
 * current hit changes, scrolls it to the middle (bringing its row in first).
 */
export function useSearchHighlights(
  rootRef: RefObject<HTMLElement | null>,
  control: RefObject<TranscriptRowsControl | null>,
  term: string,
  current: SearchHit | undefined,
) {
  const row = current?.row ?? -1;
  const nth = current?.nth ?? 0;

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !term) return;
    let frame = 0;
    const paint = () => {
      frame = 0;
      const ranges = matchRanges(root, term);
      CSS.highlights.set(ALL, new Highlight(...ranges));
      const mine = hitRange(root, ranges, row, nth);
      if (mine) CSS.highlights.set(CURRENT, new Highlight(mine));
      else CSS.highlights.delete(CURRENT);
    };
    paint();
    const observer = new MutationObserver(() => {
      frame ||= requestAnimationFrame(paint);
    });
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      CSS.highlights.delete(ALL);
      CSS.highlights.delete(CURRENT);
    };
  }, [rootRef, term, row, nth]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !term || row < 0) return;
    const show = () => {
      const range = hitRange(root, matchRanges(root, term), row, nth);
      if (range) centerRange(range, root);
      else rowElement(root, row)?.scrollIntoView({ block: "nearest" });
    };
    if (rowElement(root, row)) return show();
    // The row isn't rendered: let the virtualizer bring it in and settle first.
    control.current?.scrollToRow(row, "center");
    const timer = window.setTimeout(show, 300);
    return () => window.clearTimeout(timer);
  }, [rootRef, control, term, row, nth]);
}

const rowElement = (root: HTMLElement, row: number) =>
  root.querySelector<HTMLElement>(`[data-index="${row}"]`);

/** Every match of `term` in the text under `root`, ignoring case. A match split across elements isn't found. */
function matchRanges(root: Node, term: string): Range[] {
  const needle = term.toLowerCase();
  const ranges: Range[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue!.toLowerCase();
    for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + 1)) {
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + needle.length);
      ranges.push(range);
    }
  }
  return ranges;
}

/**
 * The hit's match on screen: its row's `nth` match. A widget can draw text a
 * different number of times than the transcript holds it, so this is the
 * closest one there is.
 */
function hitRange(root: HTMLElement, ranges: Range[], row: number, nth: number): Range | null {
  const rowEl = row < 0 ? null : rowElement(root, row);
  if (!rowEl) return null;
  const inRow = ranges.filter((r) => rowEl.contains(r.startContainer));
  return inRow[Math.min(nth, inRow.length - 1)] ?? null;
}

/** Scrolls every scrolling box from the match out to `root`, so the match sits in the middle of each. */
function centerRange(range: Range, root: HTMLElement) {
  for (let el = range.startContainer.parentElement; el; el = el.parentElement) {
    const style = getComputedStyle(el);
    const scrollsY = /auto|scroll/.test(style.overflowY) && el.scrollHeight > el.clientHeight;
    const scrollsX = /auto|scroll/.test(style.overflowX) && el.scrollWidth > el.clientWidth;
    if (scrollsY || scrollsX) {
      const box = el.getBoundingClientRect();
      const at = range.getBoundingClientRect();
      if (scrollsY) el.scrollTop += at.top - box.top - el.clientHeight / 2;
      if (scrollsX) el.scrollLeft += at.left - box.left - el.clientWidth / 2;
    }
    if (el === root) break;
  }
}
