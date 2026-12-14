import { cn } from "@/shared/lib/utils";
import { useAgents } from "../agents.store";
import { cardStatus, type Card } from "../model";
import { AgentCardHeader } from "./AgentCardHeader";
import { useGrid } from "./GridContext";

/**
 * A card filling the grid: its title bar (no close button) above an empty body
 * its terminal is moved into. Outlined while the agent needs you.
 */
export function FullscreenOverlay({
  card,
  bodyRef,
}: {
  card: Card;
  bodyRef: (el: HTMLElement | null) => void;
}) {
  const activity = useAgents((s) => s.activity[card.id]);
  const { highlight } = useGrid();
  const status = cardStatus(activity, highlight);
  return (
    <div
      className={cn(
        "absolute inset-0 z-30 bg-background flex flex-col",
        status === "needs-you" && "noir-card-needs-you",
      )}
    >
      <div
        data-card-status={status}
        className="flex items-center h-7 bg-background/40 border-b border-border/50 text-muted-foreground shrink-0"
      >
        <AgentCardHeader card={card} status={status} closable={false} />
      </div>
      <div className="flex-1 min-h-0" ref={bodyRef} />
    </div>
  );
}
