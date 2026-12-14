import React from "react";
import { Terminal, ChevronRight } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { toolResultText } from "../model";

/**
 * Widget for Bash tool
 */
export const BashWidget: React.FC<{
  command: string;
  description?: string;
  result?: any;
}> = ({ command, description, result }) => {
  const resultContent = toolResultText(result);
  const isError = result?.is_error || false;

  return (
    <div className="rounded-lg border bg-background overflow-hidden">
      <div className="px-4 py-2 bg-muted/50 flex items-center gap-2 border-b">
        <Terminal className="h-3.5 w-3.5 text-success" />
        <span className="text-xs font-mono text-muted-foreground">Terminal</span>
        {description && (
          <>
            <ChevronRight className="h-3 w-3 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">{description}</span>
          </>
        )}
        {/* Show loading indicator when no result yet */}
        {!result && (
          <div className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
            <div className="h-2 w-2 bg-success rounded-full animate-pulse" />
            <span>Running...</span>
          </div>
        )}
      </div>
      <div className="p-4 space-y-3">
        <code className="text-xs font-mono text-success block">$ {command}</code>

        {/* Show result if available */}
        {result && (
          <div
            className={cn(
              "mt-3 p-3 rounded-md border text-xs font-mono whitespace-pre-wrap overflow-x-auto",
              isError
                ? "border-destructive/20 bg-destructive/5 text-destructive"
                : "border-success/20 bg-success/5 text-success",
            )}
          >
            {resultContent || (isError ? "Command failed" : "Command completed")}
          </div>
        )}
      </div>
    </div>
  );
};
