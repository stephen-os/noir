import { AlertCircle } from "lucide-react";
import { Button } from "@/shared/ui/button";

/** Something failed: what failed, the error's message, and optionally a retry. */
export function ErrorState({
  title = "Something went wrong",
  error,
  onRetry,
}: {
  title?: string;
  error?: unknown;
  onRetry?: () => void;
}) {
  const message = error instanceof Error ? error.message : error != null ? String(error) : null;
  return (
    <div className="h-full flex items-center justify-center p-6">
      <div className="max-w-md flex items-start gap-3">
        <AlertCircle className="h-5 w-5 shrink-0 mt-0.5 text-destructive" />
        <div className="min-w-0 space-y-2">
          <p className="text-sm font-medium">{title}</p>
          {message && (
            <pre className="text-xs text-muted-foreground whitespace-pre-wrap break-words">
              {message}
            </pre>
          )}
          {onRetry && (
            <Button size="sm" variant="outline" onClick={onRetry}>
              Try again
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
