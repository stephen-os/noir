import { useCallback, useMemo, useState } from "react";
import { DndProvider } from "react-dnd";
import { TouchBackend } from "react-dnd-touch-backend";
import { MosaicWithoutDragDropContext, type MosaicPath } from "react-mosaic-component";
import "react-mosaic-component/react-mosaic-component.css";
import "@/assets/mosaic-noir.css";
import type { FullTerminalText } from "@/shared/theme/terminalTheme";
import { useHomeDirectory } from "../agents.queries";
import { openAgent, setLayout, useAgents } from "../agents.store";
import { useSnip } from "../hooks/useSnip";
import { AgentGridEmpty } from "./AgentGridEmpty";
import { AgentGridToolbar } from "./AgentGridToolbar";
import { AgentTile } from "./AgentTile";
import { FullscreenOverlay } from "./FullscreenOverlay";
import type { Card } from "../model";
import { GridContext, type Grid } from "./GridContext";
import { TerminalLayer } from "./TerminalLayer";

/**
 * The Code view's cards: a free-form tiling of real PTYs, agents running
 * `claude` and plain terminals. Cards split (drag a title bar onto another
 * card's edge), resize (drag the dividers) and go fullscreen; none is ever
 * hidden behind a tab. New cards open in `cwd`, or your home folder.
 */
export function AgentGrid({
  cwd,
  highlight,
  text,
  onPickFolder,
  onTrim,
}: {
  cwd?: string;
  /** The "Highlight the card" preference: show needs-you and your-turn. */
  highlight: boolean;
  /** How cards draw their text (Preferences › Terminal), unless one is zoomed. */
  text: FullTerminalText;
  onPickFolder: () => void;
  /** Opens a card's conversation in Threads, to trim it. */
  onTrim: (card: Card) => void;
}) {
  const cards = useAgents((s) => s.cards);
  const layout = useAgents((s) => s.layout);
  const fullscreenKey = useAgents((s) => s.fullscreenKey);
  const home = useHomeDirectory();
  const { snip, snippingKey, note } = useSnip();
  const [tileNodes, setTileNodes] = useState<Record<string, HTMLElement>>({});
  const [overlayNode, setOverlayNode] = useState<HTMLElement | null>(null);

  // A tile reports its body when it mounts, and null when it goes.
  const setTileNode = useCallback((key: string, el: HTMLElement | null) => {
    setTileNodes((nodes) => {
      if (el) return nodes[key] === el ? nodes : { ...nodes, [key]: el };
      if (!(key in nodes)) return nodes;
      const { [key]: _gone, ...rest } = nodes;
      return rest;
    });
  }, []);
  const grid = useMemo<Grid>(
    () => ({ setTileNode, snip, snippingKey, trim: onTrim, highlight, text }),
    [setTileNode, snip, snippingKey, onTrim, highlight, text],
  );
  const renderTile = useCallback(
    (key: string, path: MosaicPath) => <AgentTile cardKey={key} path={path} />,
    [],
  );

  const folder = cwd ?? home;
  const add = (kind?: "terminal") => openAgent({ cwd: folder, kind });
  const fullscreenCard = cards.find((c) => c.key === fullscreenKey);

  return (
    <GridContext.Provider value={grid}>
      <div className="h-full flex flex-col bg-background">
        <AgentGridToolbar
          count={cards.length}
          cwd={cwd}
          note={note}
          onAddTerminal={() => add("terminal")}
          onAddAgent={() => add()}
        />
        <div className="relative flex-1 min-h-0">
          {cards.length === 0 ? (
            <AgentGridEmpty cwd={cwd} onPickFolder={onPickFolder} onAddAgent={() => add()} />
          ) : (
            <>
              {/* Cards are dragged with mouse events: on Windows the window's native file
                  drops (dropping files on a card) turn off the browser's drag and drop. */}
              <DndProvider backend={TouchBackend} options={{ enableMouseEvents: true }}>
                <MosaicWithoutDragDropContext<string>
                  className="noir-mosaic"
                  value={layout}
                  // Saved only once a drag ends.
                  onChange={(next) => setLayout(next, false)}
                  onRelease={(next) => setLayout(next, true)}
                  renderTile={renderTile}
                  resize={{ minimumPaneSizePercentage: 10 }}
                  zeroStateView={<div />}
                />
              </DndProvider>
              <TerminalLayer
                cards={cards}
                home={home}
                tileNodes={tileNodes}
                overlayNode={overlayNode}
                fullscreenKey={fullscreenKey}
              />
              {fullscreenCard && (
                <FullscreenOverlay card={fullscreenCard} bodyRef={setOverlayNode} />
              )}
            </>
          )}
        </div>
      </div>
    </GridContext.Provider>
  );
}
