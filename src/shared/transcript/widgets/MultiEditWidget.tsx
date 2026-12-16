import React, { useState } from "react";
import { FileText, FileEdit, ChevronRight } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import * as Diff from "diff";
import { useSyntaxTheme } from "@/shared/theme";
import { useRevealed } from "../reveal";
import { getLanguage } from "./getLanguage";

/**
 * Widget for displaying MultiEdit tool usage
 */
export const MultiEditWidget: React.FC<{
  file_path: string;
  edits: Array<{ old_string: string; new_string: string }>;
  result?: any;
}> = ({ file_path, edits }) => {
  const revealed = useRevealed(edits.map((e) => `${e.old_string}\n${e.new_string}`).join("\n"));
  const [expanded, setIsExpanded] = useState(false);
  const isExpanded = expanded || revealed;
  const language = getLanguage(file_path);
  const syntaxTheme = useSyntaxTheme();

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 mb-2">
        <FileEdit className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm font-medium">Using tool: MultiEdit</span>
      </div>
      <div className="ml-6 space-y-2">
        <div className="flex items-center gap-2">
          <FileText className="h-3 w-3 text-info" />
          <code className="text-xs font-mono text-info">{file_path}</code>
        </div>

        <div className="space-y-1">
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            <ChevronRight
              className={cn("h-3 w-3 transition-transform", isExpanded && "rotate-90")}
            />
            {edits.length} edit{edits.length !== 1 ? "s" : ""}
          </button>

          {isExpanded && (
            <div className="space-y-3 mt-3">
              {edits.map((edit, index) => {
                const diffResult = Diff.diffLines(edit.old_string || "", edit.new_string || "", {
                  newlineIsToken: true,
                  ignoreWhitespace: false,
                });

                return (
                  <div key={index} className="space-y-1">
                    <div className="text-xs font-medium text-muted-foreground">
                      Edit {index + 1}
                    </div>
                    <div className="rounded-lg border bg-background overflow-hidden text-xs font-mono">
                      <div className="max-h-[300px] overflow-y-auto overflow-x-auto">
                        {diffResult.map((part, partIndex) => {
                          const partClass = part.added
                            ? "bg-success/10"
                            : part.removed
                              ? "bg-destructive/10"
                              : "";

                          if (!part.added && !part.removed && part.count && part.count > 8) {
                            return (
                              <div
                                key={partIndex}
                                className="px-4 py-1 bg-muted border-y border-border text-center text-muted-foreground text-xs"
                              >
                                ... {part.count} unchanged lines ...
                              </div>
                            );
                          }

                          const value = part.value.endsWith("\n")
                            ? part.value.slice(0, -1)
                            : part.value;

                          return (
                            <div key={partIndex} className={cn(partClass, "flex")}>
                              <div className="w-8 select-none text-center flex-shrink-0">
                                {part.added ? (
                                  <span className="text-success">+</span>
                                ) : part.removed ? (
                                  <span className="text-destructive">-</span>
                                ) : null}
                              </div>
                              <div className="flex-1">
                                <SyntaxHighlighter
                                  language={language}
                                  style={syntaxTheme}
                                  PreTag="div"
                                  wrapLongLines={false}
                                  customStyle={{
                                    margin: 0,
                                    padding: 0,
                                    background: "transparent",
                                  }}
                                  codeTagProps={{
                                    style: {
                                      fontSize: "0.75rem",
                                      lineHeight: "1.6",
                                    },
                                  }}
                                >
                                  {value}
                                </SyntaxHighlighter>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
