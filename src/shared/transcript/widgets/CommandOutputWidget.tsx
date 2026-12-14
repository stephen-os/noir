import React from "react";
import { ChevronRight } from "lucide-react";
import { openUrl } from "@/platform/shell";
import { logError } from "@/shared/lib/logError";
import { makeLinksClickable } from "../links";

/**
 * Widget for command output/stdout. Links in it open in the browser.
 */
export const CommandOutputWidget: React.FC<{ output: string }> = ({ output }) => {
  // Parse ANSI codes for basic styling
  const parseAnsiToReact = (text: string) => {
    // Simple ANSI parsing - handles bold (\u001b[1m) and reset (\u001b[22m)
    // eslint-disable-next-line no-control-regex -- splits on ANSI escape codes
    const parts = text.split(/(\u001b\[\d+m)/);
    let isBold = false;
    const elements: React.ReactNode[] = [];

    parts.forEach((part, idx) => {
      if (part === "\u001b[1m") {
        isBold = true;
        return;
      } else if (part === "\u001b[22m") {
        isBold = false;
        return;
        // eslint-disable-next-line no-control-regex -- matches ANSI escape codes
      } else if (part.match(/\u001b\[\d+m/)) {
        // Ignore other ANSI codes for now
        return;
      }

      if (!part) return;

      // Make links clickable within this part
      const linkElements = makeLinksClickable(part, (url) => {
        openUrl(url).catch(logError("open link"));
      });

      if (isBold) {
        elements.push(
          <span key={idx} className="font-bold">
            {linkElements}
          </span>,
        );
      } else {
        elements.push(...linkElements);
      }
    });

    return elements;
  };

  return (
    <div className="rounded-lg border bg-background/50 overflow-hidden">
      <div className="px-4 py-2 bg-muted/50 flex items-center gap-2">
        <ChevronRight className="h-3 w-3 text-success" />
        <span className="text-xs font-mono text-success">Output</span>
      </div>
      <div className="p-3">
        <pre className="text-sm font-mono text-muted-foreground whitespace-pre-wrap">
          {output ? (
            parseAnsiToReact(output)
          ) : (
            <span className="text-muted-foreground italic">No output</span>
          )}
        </pre>
      </div>
    </div>
  );
};
