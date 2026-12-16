import type { ReactNode, Ref } from "react";

/**
 * A view's page: a compact header (title, description, actions) above a
 * scrolling body, with an optional side panel (`aside`) to the body's right.
 */
export function ViewLayout({
  title,
  description,
  actions,
  scrollRef,
  aside,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** The scrolling element, for a virtualized list inside. */
  scrollRef?: Ref<HTMLDivElement>;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="h-full flex flex-col bg-background">
      <header className="flex items-center gap-3 px-4 py-2 border-b border-border/50">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold truncate">{title}</h2>
          {description && <p className="text-xs text-muted-foreground truncate">{description}</p>}
        </div>
        {actions}
      </header>
      <div className="flex-1 min-h-0 flex">
        <div ref={scrollRef} className="flex-1 min-w-0 overflow-y-auto">
          <div className="max-w-4xl mx-auto p-4 space-y-4">{children}</div>
        </div>
        {aside}
      </div>
    </div>
  );
}
