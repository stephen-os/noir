import type { ReactNode } from "react";

/** A view's left panel: a small title with its actions, an optional toolbar, and a scrolling body. */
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
    <div className="w-64 shrink-0 flex flex-col bg-background border-r border-border/60">
      <div className="flex items-center justify-between px-3 pt-2">
        <span className="text-xs font-semibold text-muted-foreground tracking-wide">{title}</span>
        <div className="flex items-center gap-0.5">{actions}</div>
      </div>
      {toolbar}
      <div className="flex-1 overflow-auto px-1">{children}</div>
    </div>
  );
}
