import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ipc, type McpServer, type NewServer } from "@/platform/ipc";
import type { ImportOutcome, Scope } from "./model";

const SERVERS = ["mcp-servers"];

/** The servers Claude Code uses in `projectPath`, or your user servers alone. */
export function useMcpServers(projectPath: string | null) {
  return useQuery({
    queryKey: [...SERVERS, projectPath],
    queryFn: () => ipc.mcpList(projectPath),
  });
}

/** A change through `claude mcp`, after which the list is read again. */
function useMcpChange<T, R>(change: (input: T) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSettled: () => queryClient.invalidateQueries({ queryKey: SERVERS }),
  });
}

export function useAddServer(projectPath: string | null) {
  return useMcpChange((server: NewServer) => ipc.mcpAdd(server, projectPath));
}

export function useRemoveServer(projectPath: string | null) {
  return useMcpChange((server: McpServer) => ipc.mcpRemove(server.name, server.scope, projectPath));
}

/** Adds each `[name, config]` in turn; one failing doesn't stop the rest. */
export function useImportJson(projectPath: string | null) {
  return useMcpChange(async ({ servers, scope }: { servers: [string, string][]; scope: Scope }) => {
    const outcomes: ImportOutcome[] = [];
    for (const [name, config] of servers) {
      try {
        await ipc.mcpAddJson(name, config, scope, projectPath);
        outcomes.push({ name, success: true });
      } catch (e) {
        outcomes.push({ name, success: false, error: e instanceof Error ? e.message : String(e) });
      }
    }
    return outcomes;
  });
}

export function useImportDesktop(projectPath: string | null) {
  return useMcpChange(async (scope: Scope): Promise<ImportOutcome[]> => {
    const result = await ipc.mcpAddFromClaudeDesktop(scope, projectPath);
    return result.servers;
  });
}

/** What Claude Code says when it tries to connect to the server. */
export function useTestServer(projectPath: string | null) {
  return useMutation({
    mutationFn: (server: McpServer) => ipc.mcpTestConnection(server.name, projectPath),
  });
}
