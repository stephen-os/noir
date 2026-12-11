import React, { useState } from "react";
import {
  FolderOpen,
  FileText,
  Search,
  Code,
  ChevronRight,
  X,
  Info,
  AlertCircle,
  FilePlus,
  ChevronDown,
} from "lucide-react";
import { cn } from "@/shared/lib/utils";

/**
 * Widget for Grep tool
 */
export const GrepWidget: React.FC<{
  pattern: string;
  include?: string;
  path?: string;
  exclude?: string;
  result?: any;
}> = ({ pattern, include, path, exclude, result }) => {
  const [isExpanded, setIsExpanded] = useState(true);

  // Extract result content if available
  let resultContent = "";
  let isError = false;

  if (result) {
    isError = result.is_error || false;
    if (typeof result.content === "string") {
      resultContent = result.content;
    } else if (result.content && typeof result.content === "object") {
      if (result.content.text) {
        resultContent = result.content.text;
      } else if (Array.isArray(result.content)) {
        resultContent = result.content
          .map((c: any) => (typeof c === "string" ? c : c.text || JSON.stringify(c)))
          .join("\n");
      } else {
        resultContent = JSON.stringify(result.content, null, 2);
      }
    }
  }

  // Parse grep results to extract file paths and matches
  const parseGrepResults = (content: string) => {
    const lines = content.split("\n").filter((line) => line.trim());
    const results: Array<{
      file: string;
      lineNumber: number;
      content: string;
    }> = [];

    lines.forEach((line) => {
      // Common grep output format: filename:lineNumber:content
      const match = line.match(/^(.+?):(\d+):(.*)$/);
      if (match) {
        results.push({
          file: match[1],
          lineNumber: parseInt(match[2], 10),
          content: match[3],
        });
      }
    });

    return results;
  };

  const grepResults = result && !isError ? parseGrepResults(resultContent) : [];

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 p-3 rounded-lg bg-gradient-to-r from-success/10 to-success/10 border border-success/20">
        <Search className="h-4 w-4 text-success" />
        <span className="text-sm font-medium">Searching with grep</span>
        {!result && (
          <div className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
            <div className="h-2 w-2 bg-success rounded-full animate-pulse" />
            <span>Searching...</span>
          </div>
        )}
      </div>

      {/* Search Parameters */}
      <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
        <div className="grid gap-2">
          {/* Pattern with regex highlighting */}
          <div className="flex items-start gap-3">
            <div className="flex items-center gap-1.5 min-w-[80px]">
              <Code className="h-3 w-3 text-success" />
              <span className="text-xs font-medium text-muted-foreground">Pattern</span>
            </div>
            <code className="flex-1 font-mono text-sm bg-success/10 border border-success/20 px-3 py-1.5 rounded-md text-success">
              {pattern}
            </code>
          </div>

          {/* Path */}
          {path && (
            <div className="flex items-start gap-3">
              <div className="flex items-center gap-1.5 min-w-[80px]">
                <FolderOpen className="h-3 w-3 text-muted-foreground" />
                <span className="text-xs font-medium text-muted-foreground">Path</span>
              </div>
              <code className="flex-1 font-mono text-xs bg-muted px-2 py-1 rounded truncate">
                {path}
              </code>
            </div>
          )}

          {/* Include/Exclude patterns in a row */}
          {(include || exclude) && (
            <div className="flex gap-4">
              {include && (
                <div className="flex items-center gap-2 flex-1">
                  <div className="flex items-center gap-1.5">
                    <FilePlus className="h-3 w-3 text-success" />
                    <span className="text-xs font-medium text-muted-foreground">Include</span>
                  </div>
                  <code className="font-mono text-xs bg-success/10 border border-success/20 px-2 py-0.5 rounded text-success">
                    {include}
                  </code>
                </div>
              )}

              {exclude && (
                <div className="flex items-center gap-2 flex-1">
                  <div className="flex items-center gap-1.5">
                    <X className="h-3 w-3 text-destructive" />
                    <span className="text-xs font-medium text-muted-foreground">Exclude</span>
                  </div>
                  <code className="font-mono text-xs bg-destructive/10 border border-destructive/20 px-2 py-0.5 rounded text-destructive">
                    {exclude}
                  </code>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Results */}
      {result && (
        <div className="space-y-2">
          {isError ? (
            <div className="flex items-center gap-3 p-4 rounded-lg bg-destructive/10 border border-destructive/20">
              <AlertCircle className="h-5 w-5 text-destructive flex-shrink-0" />
              <div className="text-sm text-destructive">{resultContent || "Search failed"}</div>
            </div>
          ) : grepResults.length > 0 ? (
            <>
              <button
                onClick={() => setIsExpanded(!isExpanded)}
                className="flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                {isExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
                <span>{grepResults.length} matches found</span>
              </button>

              {isExpanded && (
                <div className="rounded-lg border bg-background overflow-hidden">
                  <div className="max-h-[400px] overflow-y-auto">
                    {grepResults.map((match, idx) => {
                      const fileName = match.file.split("/").pop() || match.file;
                      const dirPath = match.file.substring(0, match.file.lastIndexOf("/"));

                      return (
                        <div
                          key={idx}
                          className={cn(
                            "flex items-start gap-3 p-3 border-b border-border hover:bg-muted/50 transition-colors",
                            idx === grepResults.length - 1 && "border-b-0",
                          )}
                        >
                          <div className="flex items-center gap-2 min-w-[60px]">
                            <FileText className="h-3.5 w-3.5 text-success" />
                            <span className="text-xs font-mono text-success">
                              {match.lineNumber}
                            </span>
                          </div>

                          <div className="flex-1 space-y-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-medium text-info truncate">
                                {fileName}
                              </span>
                              {dirPath && (
                                <span className="text-xs text-muted-foreground truncate">
                                  {dirPath}
                                </span>
                              )}
                            </div>
                            <code className="text-xs font-mono text-muted-foreground block whitespace-pre-wrap break-all">
                              {match.content.trim()}
                            </code>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="flex items-center gap-3 p-4 rounded-lg bg-warning/10 border border-warning/20">
              <Info className="h-5 w-5 text-warning flex-shrink-0" />
              <div className="text-sm text-warning">No matches found for the given pattern.</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
