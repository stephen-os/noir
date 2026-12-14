import type { ReactNode } from "react";
import { Bot } from "lucide-react";
import { Card, CardContent } from "@/shared/ui/card";
import { cn } from "@/shared/lib/utils";
import { Markdown } from "./Markdown";
import type { TranscriptIndex } from "./model";
import { ToolCall } from "./toolWidgets";
import type { ClaudeStreamMessage } from "./types";
import { ThinkingWidget } from "./widgets";

/** An assistant turn: its text, thinking and tool calls. Nothing when it has none of them. */
export function AssistantMessage({
  message,
  className,
  transcript,
}: {
  message: NonNullable<ClaudeStreamMessage["message"]>;
  className?: string;
  transcript: TranscriptIndex;
}) {
  const content = Array.isArray(message.content) ? message.content : [];
  const parts = content
    .map((part, idx) => assistantPart(part, idx, transcript))
    .filter((part) => part !== null);
  if (parts.length === 0) return null;

  return (
    <Card className={cn("border-primary/20 bg-primary/5", className)}>
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <Bot className="h-5 w-5 text-primary mt-0.5" />
          <div className="flex-1 space-y-2 min-w-0">
            {parts}
            {message.usage && (
              <div className="text-xs text-muted-foreground mt-2">
                Tokens: {message.usage.input_tokens} in, {message.usage.output_tokens} out
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/** One part of an assistant turn, or null for a kind that isn't shown. */
function assistantPart(part: any, key: number, transcript: TranscriptIndex): ReactNode {
  switch (part.type) {
    case "text": {
      // Ensure we have a string to render
      const text =
        typeof part.text === "string"
          ? part.text
          : part.text?.text || JSON.stringify(part.text || part);
      return <Markdown key={key} text={text} />;
    }
    case "thinking":
      return (
        <div key={key}>
          <ThinkingWidget thinking={part.thinking || ""} signature={part.signature} />
        </div>
      );
    case "tool_use":
      return <ToolCall key={key} call={part} result={transcript.results.get(part.id)} />;
    default:
      return null;
  }
}
