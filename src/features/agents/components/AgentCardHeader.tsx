import { useEffect, useState, type SyntheticEvent } from "react";
import { Camera, Maximize2, Minimize2, X } from "lucide-react";
import type { AgentStatus } from "@/shared/components/StatusDot";
import { InlineRename } from "@/shared/components/InlineRename";
import { StatusDot } from "@/shared/components/StatusDot";
import { cn } from "@/shared/lib/utils";
import { closeCard, renameCard, toggleFullscreen, useAgents } from "../agents.store";
import type { Card } from "../model";
import { useGrid } from "./GridContext";

const stop = (e: SyntheticEvent) => e.stopPropagation();

/** How long a card shows its new text size after a zoom. */
const SIZE_SHOWN_MS = 1200;

/** True for a moment after `value` changes, not when the card first shows. */
function useShownAfterChange(value: number): boolean {
  const [seen, setSeen] = useState(value);
  const [shown, setShown] = useState<number | null>(null);
  if (value !== seen) {
    setSeen(value);
    setShown(value);
  }
  useEffect(() => {
    if (shown === null) return;
    const timer = window.setTimeout(() => setShown(null), SIZE_SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [shown]);
  return shown !== null;
}

/**
 * A card's title bar contents: its state, its name (double-click to rename), and
 * its buttons. Clicks on them never start a drag of the card.
 */
export function AgentCardHeader({
  card,
  status,
  closable,
}: {
  card: Card;
  status: AgentStatus;
  /** False in fullscreen, which has no close button. */
  closable: boolean;
}) {
  const [renaming, setRenaming] = useState(false);
  const { text } = useGrid();
  const size = card.fontSize ?? text.size;
  const sizeShown = useShownAfterChange(size);
  return (
    <>
      <div className="flex-1 min-w-0 flex items-center gap-2 px-2">
        <StatusDot status={status} />
        {/* Only as wide as the name (the rest of the bar shows the drag cursor), except while renaming. */}
        <span
          onDoubleClick={() => setRenaming(true)}
          onPointerDown={renaming ? stop : undefined}
          onMouseDown={renaming ? stop : undefined}
          className={cn(
            "min-w-0 flex text-xs font-medium text-foreground cursor-text",
            renaming && "flex-1",
          )}
          title={card.name}
        >
          <InlineRename
            value={card.name}
            editing={renaming}
            onSave={(name) => renameCard(card.key, name)}
            onDone={() => setRenaming(false)}
          />
        </span>
        {!renaming && <span className="flex-1" />}
        {sizeShown && (
          <span className="text-[10px] text-muted-foreground tabular-nums shrink-0">{size}px</span>
        )}
        {status === "needs-you" && (
          <span className="text-[10px] text-warning shrink-0">needs you</span>
        )}
        {status === "your-turn" && (
          <span className="text-[10px] text-info shrink-0">your turn</span>
        )}
      </div>
      <CardControls card={card} closable={closable} />
    </>
  );
}

function CardControls({ card, closable }: { card: Card; closable: boolean }) {
  const { snip, snippingKey } = useGrid();
  const maxed = useAgents((s) => s.fullscreenKey === card.key);
  return (
    <div className="flex items-center gap-1.5 px-2 shrink-0">
      <button
        onPointerDown={stop}
        onClick={(e) => {
          stop(e);
          snip(card);
        }}
        disabled={snippingKey === card.key}
        className="hover:text-foreground disabled:opacity-50"
        title="Snip a screenshot into this card"
      >
        <Camera size={12} />
      </button>
      <button
        onPointerDown={stop}
        onClick={(e) => {
          stop(e);
          toggleFullscreen(card.key);
        }}
        className="hover:text-foreground"
        title={maxed ? "Restore" : "Fullscreen"}
      >
        {maxed ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
      </button>
      {closable && (
        <button
          onPointerDown={stop}
          onClick={(e) => {
            stop(e);
            closeCard(card.key);
          }}
          className="hover:text-destructive"
          title="Close the card"
        >
          <X size={13} />
        </button>
      )}
    </div>
  );
}
