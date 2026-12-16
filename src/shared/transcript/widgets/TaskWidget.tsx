import React, { useState } from "react";
import { ChevronRight, Sparkles, Bot, Zap } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { useRevealed } from "../reveal";

/**
 * Widget for Task tool - displays sub-agent task information
 */
export const TaskWidget: React.FC<{
  description?: string;
  prompt?: string;
  result?: any;
}> = ({ description, prompt }) => {
  const revealed = useRevealed(prompt);
  const [expanded, setIsExpanded] = useState(false);
  const isExpanded = expanded || revealed;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 mb-2">
        <div className="relative">
          <Bot className="h-4 w-4 text-info" />
          <Sparkles className="h-2.5 w-2.5 text-info absolute -top-1 -right-1" />
        </div>
        <span className="text-sm font-medium">Spawning Sub-Agent Task</span>
      </div>

      <div className="ml-6 space-y-3">
        {description && (
          <div className="rounded-lg border border-info/20 bg-info/5 p-3">
            <div className="flex items-center gap-2 mb-1">
              <Zap className="h-3.5 w-3.5 text-info" />
              <span className="text-xs font-medium text-info">Task Description</span>
            </div>
            <p className="text-sm text-foreground ml-5">{description}</p>
          </div>
        )}

        {prompt && (
          <div className="space-y-2">
            <button
              onClick={() => setIsExpanded(!isExpanded)}
              className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              <ChevronRight
                className={cn("h-3 w-3 transition-transform", isExpanded && "rotate-90")}
              />
              <span>Task Instructions</span>
            </button>

            {isExpanded && (
              <div className="rounded-lg border bg-muted/30 p-3">
                <pre className="text-xs font-mono text-muted-foreground whitespace-pre-wrap">
                  {prompt}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
