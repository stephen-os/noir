import { useState } from "react";
import { Plus } from "lucide-react";
import type { McpServer } from "@/platform/ipc";
import { ConfirmDialog, type Confirmation } from "@/shared/components/ConfirmDialog";
import { EmptyState } from "@/shared/components/EmptyState";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingState } from "@/shared/components/LoadingState";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { useMcpServers, useRemoveServer } from "../mcp.queries";
import { SCOPE_LABELS, groupByScope } from "../model";
import { AddServerDialog } from "./AddServerDialog";
import { ImportServers } from "./ImportServers";
import { McpServerRow } from "./McpServerRow";

/**
 * The MCP servers Claude Code uses (in `projectPath`, or your user servers
 * alone), grouped by scope, with add, import, test and remove.
 */
export function McpServerList({ projectPath }: { projectPath: string | null }) {
  const servers = useMcpServers(projectPath);
  const remove = useRemoveServer(projectPath);
  const [adding, setAdding] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  const askRemove = (server: McpServer) =>
    setConfirmation({
      title: `Remove ${server.name}?`,
      description: `It's removed from Claude Code's ${server.scope} config.`,
      confirmLabel: "Remove",
      onConfirm: () => remove.mutate(server),
    });

  return (
    <>
      <div className="flex justify-end">
        <Button size="sm" className="gap-2" onClick={() => setAdding(true)}>
          <Plus className="h-4 w-4" />
          Add server
        </Button>
      </div>

      {remove.error && (
        <p className="text-sm text-destructive">Couldn't remove: {remove.error.message}</p>
      )}

      {servers.error ? (
        <ErrorState
          title="Couldn't read your MCP servers"
          error={servers.error}
          onRetry={servers.refetch}
        />
      ) : !servers.data ? (
        <LoadingState />
      ) : servers.data.length === 0 ? (
        <EmptyState title="No MCP servers" description="Add one, or import them below." />
      ) : (
        groupByScope(servers.data).map(([scope, group]) => (
          <Card key={scope} className="overflow-hidden">
            <div className="px-4 py-2 bg-muted/50 border-b">
              <h4 className="text-sm font-medium">{SCOPE_LABELS[scope]}</h4>
            </div>
            <div className="divide-y">
              {group.map((server) => (
                <McpServerRow
                  key={server.name}
                  server={server}
                  projectPath={projectPath}
                  onRemove={() => askRemove(server)}
                />
              ))}
            </div>
          </Card>
        ))
      )}

      <ImportServers projectPath={projectPath} />

      {adding && <AddServerDialog projectPath={projectPath} onClose={() => setAdding(false)} />}
      <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </>
  );
}
