import { cn } from "@/shared/lib/utils";

/**
 * What went wrong, in red, after `prefix` when given ("Couldn't save: …").
 * Nothing without an error. A `truncate`d one stays on one line and shows the
 * whole message on hover.
 */
export function InlineError({
  error,
  prefix,
  truncate = false,
  className,
}: {
  error: unknown;
  prefix?: string;
  truncate?: boolean;
  className?: string;
}) {
  if (!error) return null;
  const message = error instanceof Error ? error.message : String(error);
  return (
    <p
      className={cn("text-xs text-destructive", truncate && "truncate", className)}
      title={truncate ? message : undefined}
    >
      {prefix && `${prefix}: `}
      {message}
    </p>
  );
}
