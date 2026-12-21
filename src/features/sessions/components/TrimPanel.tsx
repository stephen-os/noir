import { Scissors } from "lucide-react";
import type { Session, SessionContext } from "@/platform/ipc";
import { InlineError } from "@/shared/components/InlineError";
import { formatTokens } from "@/shared/lib/format";
import { sessionTitle } from "@/shared/lib/session";
import { Button } from "@/shared/ui/button";
import {
  toTrim,
  trimCost,
  windowShare,
  type TrimActions,
  type TrimChoice,
  type TrimCost,
  type Trimmed,
} from "../context";
import { useTrimSession } from "../sessions.queries";
import { selectSession } from "../sessions.store";

/**
 * What the chosen trim would do, before it's saved: the context of the next turn
 * before and after, and the cache's side of it. Saving writes the copy as a new
 * conversation; then the card running this one can switch to it.
 */
export function TrimPanel({
  session,
  context,
  before,
  after,
  choice,
  onClear,
  actions,
}: {
  session: Session;
  context: SessionContext;
  before: number;
  after: Trimmed;
  choice: TrimChoice;
  onClear: () => void;
  actions: TrimActions;
}) {
  const trim = useTrimSession();
  if (trim.data) return <SavedCopy copy={trim.data} actions={actions} onDone={onClear} />;

  const cost = trimCost(context, before, after);
  const share = (tokens: number) => {
    const s = windowShare(context, tokens);
    return s === null ? "" : ` (${Math.round(s * 100)}%)`;
  };
  return (
    <div className="space-y-2 rounded-md border border-primary/40 bg-primary/5 p-3">
      <p className="text-sm">
        <span className="font-semibold">
          Next turn: {formatTokens(before)}
          {share(before)} → {formatTokens(after.total)}
          {share(after.total)} tokens
        </span>
      </p>
      <p className="text-xs">{cacheText(cost, before - after.total)}</p>
      {after.thinkingDropped > 0 && (
        <p className="text-xs text-muted-foreground">
          That includes {formatTokens(after.thinkingDropped)} of Claude's thinking from the first
          change on: the API refuses thinking whose earlier conversation was edited.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Output tokens don't change. Dollars are estimates at list prices; on a subscription they're
        usage limits, not money.
      </p>
      <InlineError error={trim.error} />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          onClick={() => trim.mutate({ session, trim: toTrim(choice) })}
          disabled={trim.isPending}
        >
          <Scissors size={14} className="mr-1" />
          {trim.isPending ? "Saving…" : "Save a trimmed copy"}
        </Button>
        <Button size="sm" variant="ghost" onClick={onClear} disabled={trim.isPending}>
          Clear
        </Button>
        <span className="text-xs text-muted-foreground">
          A new conversation, “{sessionTitle(session)} (trimmed)”. This one stays as it is.
        </span>
      </div>
    </div>
  );
}

/** The cache's side of trimming now, in words. */
function cacheText(cost: TrimCost, saved: number): string {
  if (!cost.warm) {
    const cheaper = cost.extra !== null ? `, and it's ${usd(-cost.extra)} cheaper` : "";
    return `The cache has expired (the last reply was over an hour ago), so the next turn writes everything either way: trimming now costs nothing extra${cheaper}.`;
  }
  const rewrite = `The cache is warm, so the copy's first turn writes ${formatTokens(cost.rewrite)} tokens to it`;
  if (cost.extra === null || cost.perTurn === null) {
    return `${rewrite}; every turn after sends ${formatTokens(saved)} fewer.`;
  }
  if (cost.payback === 0) {
    return `${rewrite}, and it still costs less than not trimming. Every turn after saves ${usd(cost.perTurn)}.`;
  }
  const payback =
    cost.payback === null
      ? "it never pays that back"
      : `it pays that back after about ${cost.payback.toLocaleString()} ${cost.payback === 1 ? "turn" : "turns"}`;
  return `${rewrite} (${usd(cost.extra)} more than not trimming). Every turn after saves ${usd(cost.perTurn)}: ${payback}.`;
}

/** An estimate in dollars: "about $1.44", or "less than a cent". */
function usd(dollars: number): string {
  return dollars < 0.01 ? "less than a cent" : `about $${dollars.toFixed(2)}`;
}

/** The saved copy, and where to take it. */
function SavedCopy({
  copy,
  actions,
  onDone,
}: {
  copy: Session;
  actions: TrimActions;
  onDone: () => void;
}) {
  return (
    <div className="space-y-2 rounded-md border border-border/60 p-3">
      <p className="text-sm">
        Saved <span className="font-semibold">“{sessionTitle(copy)}”</span>. This conversation stays
        as it was.
      </p>
      <div className="flex flex-wrap gap-2">
        {actions.cardName && (
          <Button size="sm" onClick={() => actions.switchCard(copy)}>
            Switch {actions.cardName} to it
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={() => actions.openInCard(copy)}>
          Open it in a new card
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => selectSession({ projectId: copy.project_id, sessionId: copy.id })}
        >
          Show it here
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          Done
        </Button>
      </div>
      {actions.cardName && (
        <p className="text-xs text-muted-foreground">
          Switching restarts claude in {actions.cardName}, in the copy. This conversation goes to
          the card's history menu (the clock), to come back to.
        </p>
      )}
    </div>
  );
}
