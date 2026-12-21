import { useRef, type PointerEvent, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { dragPanel, endPanelDrag, togglePanel, useNav } from "@/shared/navigation";

/** How far the pointer moves before a press on the edge counts as a drag. */
const DRAG_START = 3;

/**
 * The current view's left panel, as VS Code's sidebar works: drag its right
 * edge to resize it, all the way left to collapse it. Collapsed, a thin edge
 * stays, to click or drag the panel back out.
 */
export function SidePanel({ children }: { children: ReactNode }) {
  const collapsed = useNav((s) => s.panelCollapsed);
  const width = useNav((s) => s.panelWidth);
  const rootRef = useRef<HTMLDivElement>(null);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !rootRef.current) return;
    e.preventDefault();
    const edge = e.currentTarget;
    const left = rootRef.current.getBoundingClientRect().left;
    const startX = e.clientX;
    const wasCollapsed = collapsed;
    const widthBefore = width;
    let dragging = false;
    edge.setPointerCapture(e.pointerId);
    document.body.classList.add("cursor-col-resize", "select-none");

    const move = (ev: globalThis.PointerEvent) => {
      dragging ||= Math.abs(ev.clientX - startX) > DRAG_START;
      if (dragging) dragPanel(ev.clientX - left);
    };
    const end = () => {
      edge.removeEventListener("pointermove", move);
      edge.removeEventListener("pointerup", end);
      edge.removeEventListener("pointercancel", end);
      document.body.classList.remove("cursor-col-resize", "select-none");
      // A click on the collapsed edge opens the panel.
      if (dragging) endPanelDrag(widthBefore);
      else if (wasCollapsed) togglePanel();
    };
    edge.addEventListener("pointermove", move);
    edge.addEventListener("pointerup", end);
    edge.addEventListener("pointercancel", end);
  };

  // One edge element in both states, so a drag that collapses the panel and
  // brings it back out keeps hold of the pointer.
  return (
    <div ref={rootRef} className="relative flex shrink-0">
      {!collapsed && (
        <div className="flex" style={{ width }}>
          {children}
        </div>
      )}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={collapsed ? "Show the panel" : "Resize the panel"}
        title={
          collapsed
            ? "Show the panel: click it, or drag it out"
            : "Drag to resize, or all the way left to hide"
        }
        onPointerDown={onPointerDown}
        className={
          collapsed
            ? "group flex w-3 cursor-col-resize items-center justify-center border-r border-border bg-muted hover:bg-accent"
            : "absolute inset-y-0 -right-1 z-10 w-2 cursor-col-resize transition-colors hover:bg-primary/40"
        }
      >
        {collapsed && (
          <ChevronRight
            size={14}
            className="shrink-0 text-foreground/70 group-hover:text-foreground"
          />
        )}
      </div>
    </div>
  );
}
