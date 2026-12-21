import { useMemo, useState, type ReactNode } from "react";
import {
  ChevronDown,
  ChevronRight,
  CircleMinus,
  Image as ImageIcon,
  ListStart,
} from "lucide-react";
import type { ContextTurn, Session, SessionContext } from "@/platform/ipc";
import { QueryState } from "@/shared/components/QueryState";
import { formatTokens } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import {
  NO_TRIM,
  contextTotal,
  hasTrim,
  largestResults,
  olderImages,
  resultLabel,
  resultsOver,
  toggled,
  trimmed,
  turnLabel,
  windowShare,
  type TrimActions,
  type TrimChoice,
} from "../context";
import { useSessionContext } from "../sessions.queries";
import { TrimPanel } from "./TrimPanel";

/**
 * What a conversation sends the model on its next turn: the system prompt and
 * tools, then each turn with its size. Open a turn for its tool results,
 * largest first. Pick turns to leave out, a turn to start from, or results to
 * empty, and save the result as a trimmed copy (#32).
 */
export function ThreadContext({ session, actions }: { session: Session; actions: TrimActions }) {
  const context = useSessionContext(session);
  return (
    <QueryState
      query={context}
      errorTitle="Couldn't read this conversation's context"
      isEmpty={(c) => c.turns.length === 0}
      empty={{ title: "Nothing sent yet" }}
    >
      {(c) => <ContextBreakdown session={session} context={c} actions={actions} />}
    </QueryState>
  );
}

function ContextBreakdown({
  session,
  context,
  actions,
}: {
  session: Session;
  context: SessionContext;
  actions: TrimActions;
}) {
  const [choice, setChoice] = useState<TrimChoice>(NO_TRIM);
  const after = useMemo(() => trimmed(context, choice), [context, choice]);
  const total = contextTotal(context);
  const share = windowShare(context, total);
  // Against the window when it's known, so the bar shows how full it is.
  const scale = context.window ?? total;
  const largest = Math.max(1, ...context.turns.map((t) => t.tokens));
  const update = (change: Partial<TrimChoice>) => setChoice((c) => ({ ...c, ...change }));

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
            ? "Not measured yet (no reply since it began or was trimmed), so only this conversation is counted: the system prompt and tools are measured with the next reply."
            : `System prompt and tools ${formatTokens(context.fixed)}, this conversation ${formatTokens(total - context.fixed)}. Replies are counted exactly; the rest is estimated and fitted to what the last request measured.`}
        </p>
      </div>

      {hasTrim(choice) ? (
        <TrimPanel
          session={session}
          context={context}
          before={total}
          after={after}
          choice={choice}
          onClear={() => setChoice(NO_TRIM)}
          actions={actions}
        />
      ) : (
        <p className="text-xs text-muted-foreground">
          To trim it, leave out turns (<CircleMinus size={11} className="inline" />
          ), start from a later one (<ListStart size={11} className="inline" />) or tick tool
          results to empty. Nothing changes until you save a copy.
        </p>
      )}
      <BulkSelect
        context={context}
        onSelect={(ids) => update({ empty: new Set([...choice.empty, ...ids]) })}
      />

      <div className="divide-y divide-border/50 rounded-md border border-border/50">
        {context.turns.map((turn, i) => {
          const removed = choice.remove.has(turn.id);
          const isStart = choice.startFrom === turn.id;
          return (
            <TurnRow
              key={turn.id}
              turn={turn}
              label={turnLabel(turn, context)}
              largest={largest}
              status={after.kept(i) ? null : removed ? "left out" : "before the start"}
              actions={
                <>
                  <TurnAction
                    on={isStart}
                    disabled={i === 0}
                    title={
                      isStart
                        ? "Start from the first turn again"
                        : "Start the copy here, leaving out every turn before this one"
                    }
                    onClick={() => update({ startFrom: isStart ? null : turn.id })}
                  >
                    <ListStart size={13} />
                  </TurnAction>
                  <TurnAction
                    on={removed}
                    title={removed ? "Keep this turn" : "Leave this turn out"}
                    onClick={() => update({ remove: toggled(choice.remove, turn.id) })}
                  >
                    <CircleMinus size={13} />
                  </TurnAction>
                </>
              }
            >
              <TurnResults
                turn={turn}
                emptied={choice.empty}
                kept={after.kept(i)}
                onToggle={(id) => update({ empty: toggled(choice.empty, id) })}
              />
            </TurnRow>
          );
        })}
      </div>
    </div>
  );
}

/** Picks tool results to empty all at once: old screenshots, or the biggest results. */
function BulkSelect({
  context,
  onSelect,
}: {
  context: SessionContext;
  onSelect: (ids: string[]) => void;
}) {
  const [recent, setRecent] = useState(5);
  const [overK, setOverK] = useState(10);
  const images = olderImages(context, recent);
  const big = resultsOver(context, overK * 1000);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span className="flex items-center gap-1">
        Screenshots before the last
        <NumberBox value={recent} onChange={setRecent} label="turns" />
        turns
        <SelectButton count={images.length} onClick={() => onSelect(images)} />
      </span>
      <span className="flex items-center gap-1">
        Results over
        <NumberBox value={overK} onChange={setOverK} label="thousand tokens" />K tokens
        <SelectButton count={big.length} onClick={() => onSelect(big)} />
      </span>
    </div>
  );
}

function NumberBox({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
}) {
  return (
    <input
      type="number"
      min={0}
      value={value}
      aria-label={label}
      onChange={(e) => onChange(Math.max(0, Math.floor(Number(e.target.value)) || 0))}
      className="w-12 rounded border border-border bg-background px-1 py-0.5 text-xs text-foreground"
    />
  );
}

function SelectButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <Button
      size="sm"
      variant="outline"
      className="h-6 px-2"
      disabled={count === 0}
      onClick={onClick}
      title="Tick them to empty in the copy"
    >
      Select {count}
    </Button>
  );
}

function TurnAction({
  on,
  disabled,
  title,
  onClick,
  children,
}: {
  on: boolean;
  disabled?: boolean;
  title: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-pressed={on}
      className={cn(
        "shrink-0 rounded p-1 hover:bg-accent disabled:pointer-events-none disabled:opacity-0",
        on ? "bg-accent text-foreground" : "text-muted-foreground",
      )}
    >
      {children}
    </button>
  );
}

function TurnRow({
  turn,
  label,
  largest,
  status,
  actions,
  children,
}: {
  turn: ContextTurn;
  label: string;
  largest: number;
  /** Why the turn isn't in the trimmed copy, if it isn't. */
  status: string | null;
  actions: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronDown : ChevronRight;
  const results = turn.results.length;
  return (
    <div>
      <div className="flex items-center gap-1 pr-2 hover:bg-muted/50">
        <button
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2 py-2 pl-3 text-left",
            status && "opacity-50",
          )}
          onClick={() => setOpen(!open)}
          aria-expanded={open}
        >
          <Chevron size={14} className="shrink-0 text-muted-foreground" />
          <span
            className={cn("min-w-0 flex-1 truncate text-sm", status && "line-through")}
            title={label}
          >
            {label}
          </span>
          <span className="shrink-0 text-xs text-muted-foreground">
            {status ?? (results > 0 ? `${results} ${results === 1 ? "result" : "results"}` : "")}
          </span>
          {turn.at && (
            <span className="shrink-0 text-xs text-muted-foreground">{when(turn.at)}</span>
          )}
          <div className="h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-primary/70" style={{ width: width(turn.tokens / largest) }} />
          </div>
          <span className="w-14 shrink-0 text-right text-xs tabular-nums">
            {formatTokens(turn.tokens)}
          </span>
        </button>
        {actions}
      </div>
      {open && children}
    </div>
  );
}

/** A turn's tool results, largest first, each to tick to empty, then the rest of it. */
function TurnResults({
  turn,
  emptied,
  kept,
  onToggle,
}: {
  turn: ContextTurn;
  emptied: ReadonlySet<string>;
  kept: boolean;
  onToggle: (id: string) => void;
}) {
  const rest = turn.tokens - turn.results.reduce((sum, result) => sum + result.tokens, 0);
  return (
    <ul className="pb-2">
      {largestResults(turn).map((result) => {
        const empty = emptied.has(result.id);
        return (
          <li key={result.id} className="flex items-center gap-2 py-0.5 pl-8 pr-3 text-xs">
            <input
              type="checkbox"
              checked={empty}
              disabled={!kept}
              onChange={() => onToggle(result.id)}
              title="Empty this result in the copy"
              className="shrink-0"
            />
            <span className="w-24 shrink-0 truncate text-muted-foreground">{result.tool}</span>
            {result.image && (
              <ImageIcon size={12} className="shrink-0 text-muted-foreground" aria-label="Image" />
            )}
            <span
              className={cn(
                "min-w-0 flex-1 truncate font-mono",
                empty && "line-through opacity-60",
              )}
              title={result.label}
            >
              {resultLabel(result)}
            </span>
            <span className="w-14 shrink-0 text-right tabular-nums">
              {formatTokens(result.tokens)}
            </span>
          </li>
        );
      })}
      <li className="flex items-center gap-2 py-0.5 pl-8 pr-3 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">
          The prompt, the replies, and what Claude Code attached
          {turn.thinking > 0 && ` (${formatTokens(turn.thinking)} of it Claude's thinking)`}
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
