import { useState } from "react";
import { ChevronDown, ChevronRight, Image as ImageIcon } from "lucide-react";
import type { ContextTurn, Session, SessionContext } from "@/platform/ipc";
import { QueryState } from "@/shared/components/QueryState";
import { formatTokens } from "@/shared/lib/format";
import { contextTotal, largestResults, resultLabel, turnLabel, windowShare } from "../context";
import { useSessionContext } from "../sessions.queries";

/**
 * What a conversation sends the model on its next turn: the system prompt and
 * tools, then each turn with its size. Open a turn for its tool results,
 * largest first.
 */
export function ThreadContext({ session }: { session: Session }) {
  const context = useSessionContext(session);
  return (
    <QueryState
      query={context}
      errorTitle="Couldn't read this conversation's context"
      isEmpty={(c) => c.turns.length === 0}
      empty={{ title: "Nothing sent yet" }}
    >
      {(c) => <ContextBreakdown context={c} />}
    </QueryState>
  );
}

function ContextBreakdown({ context }: { context: SessionContext }) {
  const total = contextTotal(context);
  const share = windowShare(context, total);
  // Against the window when it's known, so the bar shows how full it is.
  const scale = context.window ?? total;
  const largest = Math.max(1, ...context.turns.map((t) => t.tokens));
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-sm">
          <span className="font-semibold">{formatTokens(total)} tokens</span> go with the next turn
          {share !== null && context.window != null && (
            <span className="text-muted-foreground">
              {" "}
              · {percent(share)} of the {formatTokens(context.window)} window
            </span>
          )}
        </p>
        <div className="flex h-2 overflow-hidden rounded-full bg-muted">
          <div
            className="bg-muted-foreground/40"
            style={{ width: width(context.fixed / scale) }}
            title="System prompt and tools"
          />
          <div
            className="bg-primary/70"
            style={{ width: width((total - context.fixed) / scale) }}
            title="This conversation"
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {context.measured == null
            ? "No reply yet, so only this conversation is counted: the system prompt and tools are measured with the first reply."
            : `System prompt and tools ${formatTokens(context.fixed)}, this conversation ${formatTokens(total - context.fixed)}. Replies are counted exactly; the rest is estimated and fitted to what the last request measured.`}
        </p>
      </div>
      <div className="divide-y divide-border/50 rounded-md border border-border/50">
        {context.turns.map((turn) => (
          <TurnRow key={turn.id} turn={turn} label={turnLabel(turn, context)} largest={largest} />
        ))}
      </div>
    </div>
  );
}

function TurnRow({ turn, label, largest }: { turn: ContextTurn; label: string; largest: number }) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronDown : ChevronRight;
  const results = turn.results.length;
  return (
    <div>
      <button
        className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted/50"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <Chevron size={14} className="shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate text-sm" title={label}>
          {label}
        </span>
        {results > 0 && (
          <span className="shrink-0 text-xs text-muted-foreground">
            {results} {results === 1 ? "result" : "results"}
          </span>
        )}
        {turn.at && <span className="shrink-0 text-xs text-muted-foreground">{when(turn.at)}</span>}
        <div className="h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-muted">
          <div className="h-full bg-primary/70" style={{ width: width(turn.tokens / largest) }} />
        </div>
        <span className="w-14 shrink-0 text-right text-xs tabular-nums">
          {formatTokens(turn.tokens)}
        </span>
      </button>
      {open && <TurnResults turn={turn} />}
    </div>
  );
}

/** A turn's tool results, largest first, then the rest of it. */
function TurnResults({ turn }: { turn: ContextTurn }) {
  const rest = turn.tokens - turn.results.reduce((sum, result) => sum + result.tokens, 0);
  return (
    <ul className="pb-2">
      {largestResults(turn).map((result) => (
        <li key={result.id} className="flex items-center gap-2 px-9 py-0.5 text-xs">
          <span className="w-24 shrink-0 truncate text-muted-foreground">{result.tool}</span>
          {result.image && (
            <ImageIcon size={12} className="shrink-0 text-muted-foreground" aria-label="Image" />
          )}
          <span className="min-w-0 flex-1 truncate font-mono" title={result.label}>
            {resultLabel(result)}
          </span>
          <span className="w-14 shrink-0 text-right tabular-nums">
            {formatTokens(result.tokens)}
          </span>
        </li>
      ))}
      <li className="flex items-center gap-2 px-9 py-0.5 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">
          The prompt, the replies, and what Claude Code attached
        </span>
        <span className="w-14 shrink-0 text-right tabular-nums">
          {formatTokens(Math.max(0, rest))}
        </span>
      </li>
    </ul>
  );
}

function width(fraction: number): string {
  return `${Math.min(100, Math.max(0, fraction * 100))}%`;
}

function percent(share: number): string {
  const value = share * 100;
  return `${value < 10 ? value.toFixed(1) : Math.round(value)}%`;
}

/** A time today, or a day and time before that. */
function when(at: string): string {
  const date = new Date(at);
  const today = date.toDateString() === new Date().toDateString();
  return date.toLocaleString(
    [],
    today
      ? { hour: "numeric", minute: "2-digit" }
      : { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" },
  );
}
