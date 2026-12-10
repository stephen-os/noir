import { cn } from "@/shared/lib/utils";

export type AgentStatus = "needs-you" | "active" | "idle";

const LOOK: Record<AgentStatus, { colour: string; label: string }> = {
  "needs-you": { colour: "bg-warning animate-pulse", label: "Needs you" },
  active: { colour: "bg-success", label: "Active" },
  idle: { colour: "bg-muted-foreground/60", label: "Idle" },
};

/**
 * The one colour rule for an agent's state, used by the cards, the Dashboard and
 * the floating widget: amber and pulsing when it needs you, green while it's
 * active, grey when idle.
 */
export function StatusDot({ status, className }: { status: AgentStatus; className?: string }) {
  const { colour, label } = LOOK[status];
  return (
    <span
      title={label}
      aria-label={label}
      className={cn("inline-block h-2 w-2 shrink-0 rounded-full", colour, className)}
    />
  );
}
