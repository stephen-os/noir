import type { ReactNode } from "react";

/** A view's page: a compact header (title, description, actions) above a scrolling body. */
export function ViewLayout({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="h-full flex flex-col bg-background">
      <header className="flex items-center gap-3 px-4 py-2 border-b border-border/50">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">{title}</h2>
          {description && <p className="text-xs text-muted-foreground truncate">{description}</p>}
        </div>
        {actions}
      </header>
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-4xl mx-auto p-4 space-y-4">{children}</div>
      </div>
    </div>
  );
}
