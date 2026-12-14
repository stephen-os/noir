import React from "react";
import { Search } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { toolResultText } from "../model";

/**
 * Widget for Glob tool
 */
export const GlobWidget: React.FC<{ pattern: string; result?: any }> = ({ pattern, result }) => {
  const resultContent = toolResultText(result);
  const isError = result?.is_error || false;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 p-3 rounded-lg bg-muted/50">
        <Search className="h-4 w-4 text-primary" />
        <span className="text-sm">Searching for pattern:</span>
        <code className="text-sm font-mono bg-background px-2 py-0.5 rounded">{pattern}</code>
        {!result && (
          <div className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
            <div className="h-2 w-2 bg-info rounded-full animate-pulse" />
            <span>Searching...</span>
          </div>
        )}
      </div>

      {/* Show result if available */}
      {result && (
        <div
          className={cn(
            "p-3 rounded-md border text-xs font-mono whitespace-pre-wrap overflow-x-auto",
            isError
              ? "border-destructive/20 bg-destructive/5 text-destructive"
              : "border-success/20 bg-success/5 text-success",
          )}
        >
          {resultContent || (isError ? "Search failed" : "No matches found")}
        </div>
      )}
    </div>
  );
};
