import type { ReactNode } from "react";

/** Nothing to show yet: what's missing, and optionally how it appears. */
export function EmptyState({ title, description }: { title: string; description?: ReactNode }) {
  return (
    <div className="h-full min-h-32 flex flex-col items-center justify-center gap-1 p-6 text-center">
      <p className="text-sm font-medium">{title}</p>
      {description && <p className="text-xs text-muted-foreground max-w-sm">{description}</p>}
    </div>
  );
}
