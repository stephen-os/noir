import React from "react";
import { User, Bot, AlertCircle, CheckCircle2 } from "lucide-react";
import { ErrorBoundary } from "@/shared/components/ErrorBoundary";
import { Card, CardContent } from "@/shared/ui/card";
import { cn } from "@/shared/lib/utils";
import type { ClaudeStreamMessage } from "./types";
import { Markdown } from "./Markdown";
import type { TranscriptIndex } from "./model";
import { ToolCall, widgetShowsResult } from "./toolWidgets";
import { ToolResult } from "./ToolResult";
import {
  CommandWidget,
  CommandOutputWidget,
  SummaryWidget,
  SystemInitializedWidget,
  ThinkingWidget,
} from "./widgets";

interface StreamMessageProps {
  message: ClaudeStreamMessage;
  className?: string;
  /** The whole transcript's tool calls and results ([`indexTranscript`]). */
  transcript: TranscriptIndex;
}

/**
 * Component to render a single Claude Code stream message
 */
const StreamMessageComponent: React.FC<StreamMessageProps> = ({
  message,
  className,
  transcript,
}) => {
  // Skip rendering for meta messages that don't have meaningful content
  if (message.isMeta && !message.leafUuid && !message.summary) {
    return null;
  }

  // Handle summary messages
  if (message.leafUuid && message.summary && (message as any).type === "summary") {
    return <SummaryWidget summary={message.summary} leafUuid={message.leafUuid} />;
  }

  // System initialization message
  if (message.type === "system" && message.subtype === "init") {
    return (
      <SystemInitializedWidget
        sessionId={message.session_id}
        model={message.model}
        cwd={message.cwd}
        tools={message.tools}
      />
    );
  }

  // Assistant message
  if (message.type === "assistant" && message.message) {
    const msg = message.message;

    let renderedSomething = false;

    const renderedCard = (
      <Card className={cn("border-primary/20 bg-primary/5", className)}>
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <Bot className="h-5 w-5 text-primary mt-0.5" />
            <div className="flex-1 space-y-2 min-w-0">
              {msg.content &&
                Array.isArray(msg.content) &&
                msg.content.map((content: any, idx: number) => {
                  // Text content - render as markdown
                  if (content.type === "text") {
                    // Ensure we have a string to render
                    const textContent =
                      typeof content.text === "string"
                        ? content.text
                        : content.text?.text || JSON.stringify(content.text || content);

                    renderedSomething = true;
                    return <Markdown key={idx} text={textContent} />;
                  }

                  // Thinking content - render with ThinkingWidget
                  if (content.type === "thinking") {
                    renderedSomething = true;
                    return (
                      <div key={idx}>
                        <ThinkingWidget
                          thinking={content.thinking || ""}
                          signature={content.signature}
                        />
                      </div>
                    );
                  }

                  // Tool use - its tool's widget, or the raw call
                  if (content.type === "tool_use") {
                    renderedSomething = true;
                    return (
                      <ToolCall
                        key={idx}
                        call={content}
                        result={transcript.results.get(content.id)}
                      />
                    );
                  }

                  return null;
                })}

              {msg.usage && (
                <div className="text-xs text-muted-foreground mt-2">
                  Tokens: {msg.usage.input_tokens} in, {msg.usage.output_tokens} out
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    );

    if (!renderedSomething) return null;
    return renderedCard;
  }

  // User message - handle both nested and direct content structures
  if (message.type === "user") {
    // Don't render meta messages, which are for system use
    if (message.isMeta) return null;

    // Handle different message structures
    const msg = message.message || message;

    let renderedSomething = false;

    const renderedCard = (
      <Card className={cn("border-muted-foreground/20 bg-muted/20", className)}>
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <User className="h-5 w-5 text-muted-foreground mt-0.5" />
            <div className="flex-1 space-y-2 min-w-0">
              {/* Handle content that is a simple string (e.g. from user commands) */}
              {(typeof msg.content === "string" || (msg.content && !Array.isArray(msg.content))) &&
                (() => {
                  const contentStr =
                    typeof msg.content === "string" ? msg.content : String(msg.content);
                  if (contentStr.trim() === "") return null;
                  renderedSomething = true;

                  // Check if it's a command message
                  const commandMatch = contentStr.match(
                    /<command-name>(.+?)<\/command-name>[\s\S]*?<command-message>(.+?)<\/command-message>[\s\S]*?<command-args>(.*?)<\/command-args>/,
                  );
                  if (commandMatch) {
                    const [, commandName, commandMessage, commandArgs] = commandMatch;
                    return (
                      <CommandWidget
                        commandName={commandName.trim()}
                        commandMessage={commandMessage.trim()}
                        commandArgs={commandArgs?.trim()}
                      />
                    );
                  }

                  // Check if it's command output
                  const stdoutMatch = contentStr.match(
                    /<local-command-stdout>([\s\S]*?)<\/local-command-stdout>/,
                  );
                  if (stdoutMatch) {
                    const [, output] = stdoutMatch;
                    return <CommandOutputWidget output={output} />;
                  }

                  // Otherwise render as plain text
                  return <div className="text-sm">{contentStr}</div>;
                })()}

              {/* Handle content that is an array of parts */}
              {Array.isArray(msg.content) &&
                msg.content.map((content: any, idx: number) => {
                  // Tool result, unless its call's widget shows it
                  if (content.type === "tool_result") {
                    const toolCall = transcript.calls.get(content.tool_use_id);
                    if (widgetShowsResult(toolCall)) {
                      return null;
                    }
                    renderedSomething = true;
                    return <ToolResult key={idx} result={content} call={toolCall} />;
                  }

                  // Text content
                  if (content.type === "text") {
                    // Handle both string and object formats
                    const textContent =
                      typeof content.text === "string"
                        ? content.text
                        : content.text?.text || JSON.stringify(content.text);

                    renderedSomething = true;
                    return (
                      <div key={idx} className="text-sm">
                        {textContent}
                      </div>
                    );
                  }

                  return null;
                })}
            </div>
          </div>
        </CardContent>
      </Card>
    );
    if (!renderedSomething) return null;
    return renderedCard;
  }

  // Result message - render with markdown
  if (message.type === "result") {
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

  // Skip rendering if no meaningful content
  return null;
};

/** One transcript message. A message that fails to render shows an error in its place. */
export const StreamMessage = React.memo(function StreamMessage(props: StreamMessageProps) {
  return (
    <ErrorBoundary>
      <StreamMessageComponent {...props} />
    </ErrorBoundary>
  );
});
