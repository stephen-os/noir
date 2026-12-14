import { AlertCircle, CheckCircle2 } from "lucide-react";
import { Card, CardContent } from "@/shared/ui/card";
import { cn } from "@/shared/lib/utils";
import { Markdown } from "./Markdown";
import type { ClaudeStreamMessage } from "./types";

/** The end of a run: whether it worked, its final answer, and its cost, time and tokens. */
export function ResultMessage({
  message,
  className,
}: {
  message: ClaudeStreamMessage;
  className?: string;
}) {
  const isError = message.is_error || message.subtype?.includes("error");

  return (
    <Card
      className={cn(
        isError ? "border-destructive/20 bg-destructive/5" : "border-success/20 bg-success/5",
        className,
      )}
    >
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          {isError ? (
            <AlertCircle className="h-5 w-5 text-destructive mt-0.5" />
          ) : (
            <CheckCircle2 className="h-5 w-5 text-success mt-0.5" />
          )}
          <div className="flex-1 space-y-2">
            <h4 className="font-semibold text-sm">
              {isError ? "Execution Failed" : "Execution Complete"}
            </h4>

            {message.result && <Markdown text={message.result} />}

            {message.error && <div className="text-sm text-destructive">{message.error}</div>}

            <div className="text-xs text-muted-foreground space-y-1 mt-2">
              {(message.cost_usd !== undefined || message.total_cost_usd !== undefined) && (
                <div>Cost: ${(message.cost_usd || message.total_cost_usd)!.toFixed(4)} USD</div>
              )}
              {message.duration_ms !== undefined && (
                <div>Duration: {(message.duration_ms / 1000).toFixed(2)}s</div>
              )}
              {message.num_turns !== undefined && <div>Turns: {message.num_turns}</div>}
              {message.usage && (
                <div>
                  Total tokens: {message.usage.input_tokens + message.usage.output_tokens}(
                  {message.usage.input_tokens} in, {message.usage.output_tokens} out)
                </div>
              )}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
