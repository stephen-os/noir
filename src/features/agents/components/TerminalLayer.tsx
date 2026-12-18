import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { baseName } from "@/shared/lib/paths";
import { clampTextSize, terminalTextOptions } from "@/shared/theme/terminalTheme";
import { useAgents, zoomCard } from "../agents.store";
import type { Card } from "../model";
import { TerminalPane } from "../terminal/TerminalPane";
import { useGrid } from "./GridContext";

/**
 * Every card's terminal, each rendered once into its own container element that
 * is moved (appendChild) into the card's tile body, or into the fullscreen
 * overlay. React never remounts a terminal, so its PTY survives dragging,
 * retiling and fullscreen. A card without a folder waits for the home folder.
 */
export function TerminalLayer({
  cards,
  home,
  tileNodes,
  overlayNode,
  fullscreenKey,
}: {
  cards: Card[];
  home: string | undefined;
  tileNodes: Record<string, HTMLElement>;
  overlayNode: HTMLElement | null;
  fullscreenKey: string | null;
}) {
  return cards
    .filter((card) => card.cwd || home !== undefined)
    .map((card) => (
      <TerminalHost
        key={card.key}
        card={card}
        cwd={card.cwd ?? home}
        slot={fullscreenKey === card.key ? overlayNode : (tileNodes[card.key] ?? null)}
      />
    ));
}

function TerminalHost({ card, cwd, slot }: { card: Card; cwd?: string; slot: HTMLElement | null }) {
  // Made once per card; it's removed from the page when the card closes.
  const [container] = useState(() => {
    const div = document.createElement("div");
    div.style.width = "100%";
    div.style.height = "100%";
    return div;
  });
  useEffect(() => {
    if (slot && container.parentElement !== slot) slot.appendChild(container);
  }, [slot, container]);
  useEffect(() => () => container.remove(), [container]);

  const { text } = useGrid();
  // Restarting a card in an earlier session makes a new terminal.
  const relaunch = useAgents((s) => s.relaunches[card.key] ?? 0);
  const size = card.fontSize ?? text.size;
  const plainShell = card.kind === "terminal";
  // The launch whose conversation wasn't on disk any more, while that's shown.
  const [goneAt, setGoneAt] = useState<number | null>(null);
  return createPortal(
    <div className="h-full w-full flex flex-col">
      <div className="relative flex-1 min-h-0">
        {/* Over the terminal, not above it: resizing it as claude starts garbles it. */}
        {goneAt === relaunch && (
          <div className="absolute inset-x-0 top-0 z-20 flex items-center gap-2 px-3 py-1.5 text-[11px] bg-card border-b border-border text-muted-foreground select-none">
            <span className="flex-1">
              This card&apos;s conversation isn&apos;t on disk any more, so a new one started. Its
              earlier ones are under the clock above.
            </span>
            <button
              onClick={() => setGoneAt(null)}
              className="hover:text-foreground"
              title="Dismiss"
            >
              <X size={12} />
            </button>
          </div>
        )}
        <TerminalPane
          key={relaunch}
          id={card.id}
          noirAgentId={card.id}
          claudeSession={plainShell ? undefined : card.sessionId}
          textOptions={terminalTextOptions(text, size)}
          onZoom={(step) => zoomCard(card.key, clampTextSize(size + step))}
          onZoomReset={() => zoomCard(card.key, undefined)}
          onConversationGone={card.earlierSessions?.length ? () => setGoneAt(relaunch) : undefined}
          cwd={cwd}
          visible
        />
      </div>
      <div className="px-3 py-1 border-t border-border/40 text-[10px] text-muted-foreground truncate bg-card select-none">
        {cwd ? baseName(cwd) : "~"} · {plainShell ? "terminal" : "claude"}
      </div>
    </div>,
    container,
  );
}
