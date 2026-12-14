import React from "react";
import { ErrorBoundary } from "@/shared/components/ErrorBoundary";
import { AssistantMessage } from "./AssistantMessage";
import type { TranscriptIndex } from "./model";
import { ResultMessage } from "./ResultMessage";
import type { ClaudeStreamMessage } from "./types";
import { UserMessage } from "./UserMessage";
import { SummaryWidget, SystemInitializedWidget } from "./widgets";

interface StreamMessageProps {
  message: ClaudeStreamMessage;
  className?: string;
  /** The whole transcript's tool calls and results ([`indexTranscript`]). */
  transcript: TranscriptIndex;
}

/** A single Claude Code stream message, drawn by its type. */
const StreamMessageComponent: React.FC<StreamMessageProps> = ({
  message,
  className,
  transcript,
}) => {
  // Skip rendering for meta messages that don't have meaningful content
  if (message.isMeta && !message.leafUuid && !message.summary) {
    return null;
  }

  if (message.leafUuid && message.summary && (message as any).type === "summary") {
    return <SummaryWidget summary={message.summary} leafUuid={message.leafUuid} />;
  }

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

  if (message.type === "assistant" && message.message) {
    return (
      <AssistantMessage message={message.message} className={className} transcript={transcript} />
    );
  }

  if (message.type === "user") {
    return <UserMessage message={message} className={className} transcript={transcript} />;
  }

  if (message.type === "result") {
    return <ResultMessage message={message} className={className} />;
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
