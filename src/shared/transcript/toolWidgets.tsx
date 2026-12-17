import type { ReactNode } from "react";
import { Terminal } from "lucide-react";
import {
  BashWidget,
  EditWidget,
  GlobWidget,
  GrepWidget,
  LSWidget,
  MCPWidget,
  MultiEditWidget,
  ReadWidget,
  TaskWidget,
  TodoReadWidget,
  TodoWidget,
  WebFetchWidget,
  WebSearchWidget,
  WriteWidget,
} from "./widgets";
import { ToolResult } from "./ToolResult";
import type { ToolResultBlock, ToolUse } from "./types";

/** Draws a tool's call and its result, or returns null when the input doesn't fit the widget. */
type ToolWidget = (input: any, result: unknown) => ReactNode | null;

/** The tools with a widget of their own, by lowercased name. */
const TOOL_WIDGETS: Record<string, ToolWidget> = {
  task: (input, result) =>
    input ? (
      <TaskWidget description={input.description} prompt={input.prompt} result={result} />
    ) : null,
  edit: (input, result) => (input?.file_path ? <EditWidget {...input} result={result} /> : null),
  multiedit: (input, result) =>
    input?.file_path && input?.edits ? <MultiEditWidget {...input} result={result} /> : null,
  todowrite: (input, result) =>
    input?.todos ? <TodoWidget todos={input.todos} result={result} /> : null,
  todoread: (input, result) => <TodoReadWidget todos={input?.todos} result={result} />,
  ls: (input, result) => (input?.path ? <LSWidget path={input.path} result={result} /> : null),
  read: (input, result) =>
    input?.file_path ? <ReadWidget filePath={input.file_path} result={result} /> : null,
  glob: (input, result) =>
    input?.pattern ? <GlobWidget pattern={input.pattern} result={result} /> : null,
  bash: (input, result) =>
    input?.command ? (
      <BashWidget command={input.command} description={input.description} result={result} />
    ) : null,
  write: (input, result) =>
    input?.file_path && input?.content ? (
      <WriteWidget filePath={input.file_path} content={input.content} result={result} />
    ) : null,
  grep: (input, result) =>
    input?.pattern ? (
      <GrepWidget
        pattern={input.pattern}
        include={input.include}
        path={input.path}
        exclude={input.exclude}
        result={result}
      />
    ) : null,
  websearch: (input, result) =>
    input?.query ? <WebSearchWidget query={input.query} result={result} /> : null,
  webfetch: (input, result) =>
    input?.url ? <WebFetchWidget url={input.url} prompt={input.prompt} result={result} /> : null,
};

/** A tool call's widget, or null when it has none. Every MCP tool (`mcp__…`) shares one. */
function toolWidget(call: ToolUse, result?: unknown): ReactNode | null {
  const name = call.name?.toLowerCase();
  if (!name) return null;
  if (name.startsWith("mcp__")) {
    return <MCPWidget toolName={call.name!} input={call.input} result={result} />;
  }
  return TOOL_WIDGETS[name]?.(call.input, result) ?? null;
}

/**
 * Whether a tool call gets its own widget. The widget stands in for the call's
 * result, so the result isn't shown separately; a call without one shows both.
 */
export function widgetShowsResult(call: ToolUse | undefined): boolean {
  return !!call && toolWidget(call) !== null;
}

/** The tools whose widget draws the result as well as the call. The others draw only the call (#20). */
const DRAWS_RESULT = new Set([
  "bash",
  "glob",
  "grep",
  "ls",
  "read",
  "todoread",
  "webfetch",
  "websearch",
]);

/** Whether a tool call's widget draws its result. When it doesn't, only a failure is shown. */
export function widgetDrawsResult(call: ToolUse | undefined): boolean {
  return widgetShowsResult(call) && DRAWS_RESULT.has(call!.name!.toLowerCase());
}

/**
 * Whether a call's failed result shows under its widget: the widget draws only
 * the call, so without this a failed Edit or Write would look as if it worked.
 */
export function failureShownUnderWidget(call: ToolUse | undefined, result: unknown): boolean {
  return (
    widgetShowsResult(call) &&
    !widgetDrawsResult(call) &&
    (result as ToolResultBlock | undefined)?.is_error === true
  );
}

/** A tool call: its tool's widget (with the result under it if it failed), or the tool's name and input as JSON. */
export function ToolCall({ call, result }: { call: ToolUse; result?: unknown }) {
  const widget = toolWidget(call, result);
  if (widget) {
    return (
      <div className="space-y-2">
        {widget}
        {failureShownUnderWidget(call, result) && (
          <ToolResult result={result as ToolResultBlock} call={call} />
        )}
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Terminal className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm font-medium">
          Using tool: <code className="font-mono">{call.name}</code>
        </span>
      </div>
      {call.input && (
        <div className="ml-6 p-2 bg-background rounded-md border">
          <pre className="text-xs font-mono overflow-x-auto">
            {JSON.stringify(call.input, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
