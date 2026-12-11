import React, { useState } from "react";
import { Code, ChevronRight, ChevronDown, Package2, Sparkles, Zap, ChevronUp } from "lucide-react";
import { Badge } from "@/shared/ui/badge";
import { cn } from "@/shared/lib/utils";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { useSyntaxTheme } from "@/shared/theme";

/**
 * Widget for MCP (Model Context Protocol) tools
 */
export const MCPWidget: React.FC<{
  toolName: string;
  input?: any;
  result?: any;
}> = ({ toolName, input }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const syntaxTheme = useSyntaxTheme();

  // Parse the tool name to extract components
  // Format: mcp__namespace__method
  const parts = toolName.split("__");
  const namespace = parts[1] || "";
  const method = parts[2] || "";

  // Format namespace for display (handle kebab-case and snake_case)
  const formatNamespace = (ns: string) => {
    return ns
      .replace(/-/g, " ")
      .replace(/_/g, " ")
      .split(" ")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");
  };

  // Format method name
  const formatMethod = (m: string) => {
    return m
      .replace(/_/g, " ")
      .split(" ")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");
  };

  const hasInput = input && Object.keys(input).length > 0;
  const inputString = hasInput ? JSON.stringify(input, null, 2) : "";
  const isLargeInput = inputString.length > 200;

  // Count tokens approximation (very rough estimate)
  const estimateTokens = (str: string) => {
    // Rough approximation: ~4 characters per token
    return Math.ceil(str.length / 4);
  };

  const inputTokens = hasInput ? estimateTokens(inputString) : 0;

  return (
    <div className="rounded-lg border border-info/20 bg-gradient-to-br from-info/5 to-info/5 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 bg-gradient-to-r from-info/10 to-info/10 border-b border-info/20">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="relative">
              <Package2 className="h-4 w-4 text-info" />
              <Sparkles className="h-2.5 w-2.5 text-info absolute -top-1 -right-1" />
            </div>
            <span className="text-sm font-medium text-info">MCP Tool</span>
          </div>
          {hasInput && (
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="text-xs border-info/30 text-info">
                ~{inputTokens} tokens
              </Badge>
              {isLargeInput && (
                <button
                  onClick={() => setIsExpanded(!isExpanded)}
                  className="text-info hover:text-info transition-colors"
                >
                  {isExpanded ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Tool Path */}
      <div className="px-4 py-3 space-y-3">
        <div className="flex items-center gap-2 text-sm">
          <span className="text-info font-medium">MCP</span>
          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="text-info font-medium">{formatNamespace(namespace)}</span>
          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
          <div className="flex items-center gap-1.5">
            <Zap className="h-3.5 w-3.5 text-info" />
            <code className="text-sm font-mono font-semibold text-foreground">
              {formatMethod(method)}
              <span className="text-muted-foreground">()</span>
            </code>
          </div>
        </div>

        {/* Input Parameters */}
        {hasInput && (
          <div
            className={cn(
              "transition-all duration-200",
              !isExpanded && isLargeInput && "max-h-[200px]",
            )}
          >
            <div className="relative">
              <div
                className={cn(
                  "rounded-lg border bg-background/50 overflow-hidden",
                  !isExpanded && isLargeInput && "max-h-[200px]",
                )}
              >
                <div className="px-3 py-2 border-b bg-muted/50 flex items-center gap-2">
                  <Code className="h-3 w-3 text-info" />
                  <span className="text-xs font-mono text-muted-foreground">Parameters</span>
                </div>
                <div
                  className={cn("overflow-auto", !isExpanded && isLargeInput && "max-h-[150px]")}
                >
                  <SyntaxHighlighter
                    language="json"
                    style={syntaxTheme}
                    customStyle={{
                      margin: 0,
                      padding: "0.75rem",
                      background: "transparent",
                      fontSize: "0.75rem",
                      lineHeight: "1.5",
                    }}
                    wrapLongLines={false}
                  >
                    {inputString}
                  </SyntaxHighlighter>
                </div>
              </div>

              {/* Gradient fade for collapsed view */}
              {!isExpanded && isLargeInput && (
                <div className="absolute bottom-0 left-0 right-0 h-12 bg-gradient-to-t from-background/80 to-transparent pointer-events-none" />
              )}
            </div>

            {/* Expand hint */}
            {!isExpanded && isLargeInput && (
              <div className="text-center mt-2">
                <button
                  onClick={() => setIsExpanded(true)}
                  className="text-xs text-info hover:text-info transition-colors inline-flex items-center gap-1"
                >
                  <ChevronDown className="h-3 w-3" />
                  Show full parameters
                </button>
              </div>
            )}
          </div>
        )}

        {/* No input message */}
        {!hasInput && (
          <div className="text-xs text-muted-foreground italic px-2">No parameters required</div>
        )}
      </div>
    </div>
  );
};
