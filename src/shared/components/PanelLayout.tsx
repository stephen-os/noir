import type { ReactNode } from "react";
import { PanelLeftClose } from "lucide-react";
import { togglePanel } from "@/shared/navigation";

/**
 * A view's left panel: a small title with its actions and a button that hides
 * it, an optional toolbar, and a scrolling body. It fills the width the shell
 * gives it.
 */
export function PanelLayout({
  title,
  actions,
  toolbar,
  children,
}: {
  title: string;
  actions?: ReactNode;
  /** Below the title: a search box, a hint. */
  toolbar?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="w-full min-w-0 flex flex-col bg-background border-r border-border/60">
      <div className="flex items-center justify-between gap-2 px-3 pt-2">
        <span className="truncate text-xs font-semibold text-muted-foreground tracking-wide">
          {title}
        </span>
        <div className="flex items-center gap-0.5">
          {actions}
          <button
            onClick={togglePanel}
            title="Hide the panel"
            className="p-0.5 rounded hover:bg-accent text-muted-foreground"
          >
            <PanelLeftClose size={13} />
          </button>
        </div>
      </div>
      {toolbar}
      <div className="flex-1 overflow-auto px-1">{children}</div>
    </div>
  );
}
