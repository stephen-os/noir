import React from "react";
import { ErrorBoundary } from "@/shared/components/ErrorBoundary";
import { AssistantMessage } from "./AssistantMessage";
import { messageKind, type TranscriptIndex } from "./model";
import { ResultMessage } from "./ResultMessage";
import type { ClaudeStreamMessage } from "./types";
import { UserMessage } from "./UserMessage";
import { SummaryWidget, SystemInitializedWidget } from "./widgets";

interface StreamMessageProps {
  message: ClaudeStreamMessage;
  /** The whole transcript's tool calls and results ([`indexTranscript`]). */
  transcript: TranscriptIndex;
}

/** A single Claude Code stream message, drawn by its type. */
const StreamMessageComponent: React.FC<StreamMessageProps> = ({ message, transcript }) => {
  // Skip rendering for meta messages that don't have meaningful content
  if (message.isMeta && !message.leafUuid && !message.summary) {
    return null;
  }

  switch (messageKind(message)) {
    case "summary":
      return <SummaryWidget summary={message.summary} leafUuid={message.leafUuid} />;
    case "init":
      return (
        <SystemInitializedWidget
          sessionId={message.session_id}
          model={message.model}
          cwd={message.cwd}
          tools={message.tools}
        />
      );
    case "assistant":
      return <AssistantMessage message={message.message!} transcript={transcript} />;
    case "user":
      return <UserMessage message={message} transcript={transcript} />;
    case "result":
      return <ResultMessage message={message} />;
    default:
      return null;
  }
};

/** One transcript message. A message that fails to render shows an error in its place. */
export const StreamMessage = React.memo(function StreamMessage(props: StreamMessageProps) {
  return (
    <ErrorBoundary>
      <StreamMessageComponent {...props} />
    </ErrorBoundary>
  );
});
