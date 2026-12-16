import { useEffect, useRef, type RefObject } from "react";
import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { MAX_HITS, type SearchHit } from "./search";

/**
 * A transcript's search as a side panel, like Word's navigation pane: the term,
 * the count with previous and next, and every match as a snippet of the text
 * around it. Click a snippet to go to it; Enter and Shift+Enter step; Esc closes.
 */
export function SearchPanel({
  inputRef,
  term,
  onTermChange,
  hits,
  current,
  onGoTo,
  onClose,
}: {
  inputRef: RefObject<HTMLInputElement>;
  term: string;
  onTermChange: (term: string) => void;
  hits: SearchHit[];
  /** The hit you're on, or -1 before you've gone to one. */
  current: number;
  onGoTo: (hit: number) => void;
  onClose: () => void;
}) {
  // Opening it selects the last term, so typing replaces it.
  useEffect(() => {
    inputRef.current?.select();
  }, [inputRef]);

  // In braces: WebView2's scrollIntoView returns a Promise, which React would take for the cleanup.
  const currentRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const step = (by: 1 | -1) => {
    if (hits.length === 0) return;
    // Before you've gone to one, next starts at the top and previous at the bottom.
    if (current < 0) onGoTo(by === 1 ? 0 : hits.length - 1);
    else onGoTo((current + by + hits.length) % hits.length);
  };

  return (
    <aside className="w-80 shrink-0 flex flex-col border-l border-border/50 bg-background">
      <div className="p-2 space-y-1.5 border-b border-border/50">
        <div className="relative">
          <Search
            size={14}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={inputRef}
            value={term}
            placeholder="Search this thread"
            className="h-8 pl-8"
            onChange={(e) => onTermChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                step(e.shiftKey ? -1 : 1);
              } else if (e.key === "Escape") {
                onClose();
              }
            }}
          />
        </div>
        <div className="flex items-center gap-0.5 text-xs text-muted-foreground">
          <span className="flex-1 pl-1">{countLabel(term, hits.length, current)}</span>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            title="Previous (Shift+Enter)"
            disabled={hits.length === 0}
            onClick={() => step(-1)}
          >
            <ChevronUp size={14} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            title="Next (Enter)"
            disabled={hits.length === 0}
            onClick={() => step(1)}
          >
            <ChevronDown size={14} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            title="Close (Esc)"
            onClick={onClose}
          >
            <X size={14} />
          </Button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        {hits.map((hit, i) => (
          <button
            key={i}
            ref={i === current ? currentRef : undefined}
            // Focus stays in the search box, so Enter carries on from here.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onGoTo(i)}
            className={cn(
              "block w-full text-left px-3 py-2 border-b border-border/30 hover:bg-accent",
              i === current && "bg-accent",
            )}
          >
            <div className="text-[11px] text-muted-foreground">{hit.label}</div>
            <div className="text-xs break-words">
              {hit.before}
              <mark className="rounded-sm bg-warning/40 text-foreground">{hit.match}</mark>
              {hit.after}
            </div>
          </button>
        ))}
      </div>
    </aside>
  );
}

function countLabel(term: string, count: number, current: number): string {
  if (!term) return "";
  if (count === 0) return "No results";
  const total = count === MAX_HITS ? `${MAX_HITS}+` : String(count);
  return current < 0 ? `${total} results` : `${current + 1} of ${total}`;
}
