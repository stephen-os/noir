import type { ReactNode } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { classifyToolResult } from "./model";
import {
  EditResultWidget,
  LSResultWidget,
  MultiEditResultWidget,
  ReadResultWidget,
  SystemReminderWidget,
} from "./widgets";
import type { ToolResultBlock, ToolUse } from "./types";

/** A tool result shown on its own, because no widget for its call shows it. */
export function ToolResult({ result, call }: { result: ToolResultBlock; call?: ToolUse }) {
  const view = classifyToolResult(result, call);
  switch (view.kind) {
    case "reminder":
      return (
        <ResultSection title="Tool Result">
          {view.before && <ResultText text={view.before} />}
          <div className="ml-6">
            <SystemReminderWidget message={view.reminder} />
          </div>
          {view.after && <ResultText text={view.after} />}
        </ResultSection>
      );
    case "edit":
      return (
        <ResultSection title="Edit Result">
          <EditResultWidget content={view.text} />
        </ResultSection>
      );
    case "multiedit":
      return (
        <ResultSection title="MultiEdit Result">
          <MultiEditResultWidget content={view.text} />
        </ResultSection>
      );
    case "ls":
      return (
        <ResultSection title="Directory Contents">
          <LSResultWidget content={view.text} />
        </ResultSection>
      );
    case "read":
      return (
        <ResultSection title="Read Result">
          <ReadResultWidget content={view.text} filePath={view.filePath} />
        </ResultSection>
      );
    case "empty":
      return (
        <ResultSection title="Tool Result">
          <div className="ml-6 p-3 bg-muted/50 rounded-md border text-sm text-muted-foreground italic">
            Tool did not return any output
          </div>
        </ResultSection>
      );
    case "text":
      return (
        <ResultSection title="Tool Result" error={view.isError}>
          <ResultText text={view.text} />
        </ResultSection>
      );
  }
}

/** A result under a header: a tick (or an alert, for an error) and what the result is. */
function ResultSection({
  title,
  error = false,
  children,
}: {
  title: string;
  error?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        {error ? (
          <AlertCircle className="h-4 w-4 text-destructive" />
        ) : (
          <CheckCircle2 className="h-4 w-4 text-success" />
        )}
        <span className="text-sm font-medium">{title}</span>
      </div>
      {children}
    </div>
  );
}

function ResultText({ text }: { text: string }) {
  return (
    <div className="ml-6 p-2 bg-background rounded-md border">
      <pre className="text-xs font-mono overflow-x-auto whitespace-pre-wrap">{text}</pre>
    </div>
  );
}
