/** Fills its area with a quiet "Loading…" while data or code arrives. */
export function LoadingState({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
      {label}
    </div>
  );
}
