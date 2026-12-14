import { Globe, Loader2, PlugZap, Terminal, Trash2 } from "lucide-react";
import type { McpServer } from "@/platform/ipc";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { useTestServer } from "../mcp.queries";

/**
 * One server: how it runs (its command line or URL, and which environment
 * variables it gets, not their values), a connection test, and remove.
 */
export function McpServerRow({
  server,
  projectPath,
  onRemove,
}: {
  server: McpServer;
  projectPath: string | null;
  onRemove: () => void;
}) {
  const test = useTestServer(projectPath);
  const stdio = server.transport === "stdio";
  const target = stdio ? [server.command, ...server.args].join(" ") : server.url;
  const envKeys = Object.keys(server.env);
  return (
    <div className="p-4 space-y-2">
      <div className="flex items-start gap-3">
        {stdio ? (
          <Terminal className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
        ) : (
          <Globe className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
        )}
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">{server.name}</span>
            <Badge variant="outline" className="text-xs">
              {server.transport}
            </Badge>
          </div>
          <p className="text-xs font-mono text-muted-foreground break-all">{target}</p>
          {envKeys.length > 0 && (
            <p className="text-xs text-muted-foreground">Environment: {envKeys.join(", ")}</p>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5"
          title="Ask Claude Code to connect to it"
          disabled={test.isPending}
          onClick={() => test.mutate(server)}
        >
          {test.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <PlugZap className="h-4 w-4" />
          )}
          Test
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-destructive hover:text-destructive"
          title="Remove"
          onClick={onRemove}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      {(test.data || test.error) && (
        <pre className="ml-7 p-2 rounded-md bg-muted/50 text-xs whitespace-pre-wrap">
          {test.error ? test.error.message : test.data}
        </pre>
      )}
    </div>
  );
}
