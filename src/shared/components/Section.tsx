import type { ReactNode } from "react";

/** A titled group within a view, such as one area of settings. `actions` sit at its top right. */
export function Section({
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
    <section className="rounded-lg border border-border/60 bg-card">
      <div className="flex items-start gap-3 px-4 py-3 border-b border-border/40">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-medium">{title}</h3>
          {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
        </div>
        {actions}
      </div>
      <div className="p-4 space-y-4">{children}</div>
    </section>
  );
}
