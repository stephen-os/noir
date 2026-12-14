import type { ReactNode } from "react";
import { User } from "lucide-react";
import { Card, CardContent } from "@/shared/ui/card";
import { cn } from "@/shared/lib/utils";
import type { TranscriptIndex } from "./model";
import { widgetShowsResult } from "./toolWidgets";
import { ToolResult } from "./ToolResult";
import type { ClaudeStreamMessage } from "./types";
import { CommandOutputWidget, CommandWidget } from "./widgets";

/**
 * A user turn: a prompt or slash command, or the tool results and text it
 * carries. Nothing when all of it is empty or already shown by a widget.
 */
export function UserMessage({
  message,
  className,
  transcript,
}: {
  message: ClaudeStreamMessage;
  className?: string;
  transcript: TranscriptIndex;
}) {
  // Don't render meta messages, which are for system use
  if (message.isMeta) return null;

  // The content sits in `message.message`, or on the message itself
  const parts = userParts((message.message || message).content, transcript);
  if (parts.length === 0) return null;

  return (
    <Card className={cn("border-muted-foreground/20 bg-muted/20", className)}>
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <User className="h-5 w-5 text-muted-foreground mt-0.5" />
          <div className="flex-1 space-y-2 min-w-0">{parts}</div>
        </div>
      </CardContent>
    </Card>
  );
}

/** A turn's content is one string (e.g. a slash command) or a list of parts. */
function userParts(content: unknown, transcript: TranscriptIndex): ReactNode[] {
  if (Array.isArray(content)) {
    return content
      .map((part, idx) => userPart(part, idx, transcript))
      .filter((part) => part !== null);
  }
  const text = content ? String(content) : "";
  if (text.trim() === "") return [];
  return [<StringTurn key="text" text={text} />];
}

/** One part of a user turn, or null when it isn't shown. */
function userPart(part: any, key: number, transcript: TranscriptIndex): ReactNode {
  if (part.type === "tool_result") {
    // Skipped when the widget for its call already shows it
    const call = transcript.calls.get(part.tool_use_id);
    return widgetShowsResult(call) ? null : <ToolResult key={key} result={part} call={call} />;
  }
  if (part.type === "text") {
    // Handle both string and object formats
    const text =
      typeof part.text === "string" ? part.text : part.text?.text || JSON.stringify(part.text);
    return (
      <div key={key} className="text-sm">
        {text}
      </div>
    );
  }
  return null;
}

/** A turn given as one string: a slash command, a command's output, or plain text. */
function StringTurn({ text }: { text: string }) {
  const command = text.match(
    /<command-name>(.+?)<\/command-name>[\s\S]*?<command-message>(.+?)<\/command-message>[\s\S]*?<command-args>(.*?)<\/command-args>/,
  );
  if (command) {
    const [, commandName, commandMessage, commandArgs] = command;
    return (
      <CommandWidget
        commandName={commandName.trim()}
        commandMessage={commandMessage.trim()}
        commandArgs={commandArgs?.trim()}
      />
    );
  }

  const stdout = text.match(/<local-command-stdout>([\s\S]*?)<\/local-command-stdout>/);
  if (stdout) return <CommandOutputWidget output={stdout[1]} />;

  return <div className="text-sm">{text}</div>;
}
