import { useCallback } from "react";
import { MosaicWindow, useMosaicWindow, type MosaicPath } from "react-mosaic-component";
import { cn } from "@/shared/lib/utils";
import { useAgents } from "../agents.store";
import { cardStatus } from "../model";
import { AgentCardHeader } from "./AgentCardHeader";
import { useGrid } from "./GridContext";

/**
 * One card in the mosaic: its title bar and an empty body that its terminal is
 * moved into (see TerminalLayer). Kept outside the cards' data so dragging and
 * retiling never remount a terminal.
 */
export function AgentTile({ cardKey, path }: { cardKey: string; path: MosaicPath }) {
  const name = useAgents((s) => s.cards.find((c) => c.key === cardKey)?.name ?? cardKey);
  const { setTileNode } = useGrid();
  // Stable, so it runs only when the tile mounts and unmounts.
  const bodyRef = useCallback(
    (el: HTMLElement | null) => setTileNode(cardKey, el),
    [cardKey, setTileNode],
  );
  return (
    <MosaicWindow<string>
      path={path}
      // The title bar connects itself as the drag source (TileToolbar): the
      // default would hand the toolbar component to react-dnd, which only
      // accepts native elements.
      draggable={false}
      title={name}
      renderToolbar={() => <TileToolbar cardKey={cardKey} />}
    >
      <div className="h-full w-full" ref={bodyRef} />
    </MosaicWindow>
  );
}

/**
 * The whole title bar is the drag handle. A lone card (the root) has nowhere to
 * dock, so it isn't draggable. `data-card-status` lets the card's outline show it.
 */
function TileToolbar({ cardKey }: { cardKey: string }) {
  const card = useAgents((s) => s.cards.find((c) => c.key === cardKey));
  const activity = useAgents((s) => (card ? s.activity[card.id] : undefined));
  const { highlight } = useGrid();
  const { mosaicWindowActions } = useMosaicWindow();
  if (!card) return <div className="h-7 flex-1" />;

  const status = cardStatus(activity, highlight);
  const draggable = mosaicWindowActions.getPath().length > 0;
  const bar = (
    <div
      data-card-status={status}
      className={cn(
        // Not selectable: dragging the card would select the title bar text it crosses.
        "flex items-center h-7 flex-1 min-w-0 bg-background border-b border-border/50 text-muted-foreground select-none",
        draggable && "cursor-move",
      )}
    >
      <AgentCardHeader card={card} status={status} closable />
    </div>
  );
  return draggable ? (mosaicWindowActions.connectDragSource(bar) ?? bar) : bar;
}
