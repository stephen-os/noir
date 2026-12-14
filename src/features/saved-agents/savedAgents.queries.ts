import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ipc, type Agent, type AgentRun } from "@/platform/ipc";
import { pickJsonFile, pickJsonSavePath } from "@/platform/window";

const AGENTS = ["saved-agents"];
const RUNS = ["saved-agent-runs"];

export function useSavedAgents() {
  return useQuery({ queryKey: AGENTS, queryFn: () => ipc.listAgents() });
}

/** Past and running runs, newest first; re-read every 2 s while one is running. */
export function useAgentRuns() {
  return useQuery({
    queryKey: RUNS,
    queryFn: () => ipc.listAgentRuns(null),
    refetchInterval: (query) =>
      query.state.data?.some((r) => r.status === "running") ? 2000 : false,
  });
}

/** A run's output: its transcript once it has one, else what it printed so far. */
export function useRunOutput(run: AgentRun) {
  return useQuery({
    queryKey: [...RUNS, run.id, "output"],
    queryFn: () => ipc.getSessionOutput(run.id ?? 0),
    refetchInterval: run.status === "running" ? 2000 : false,
  });
}

export function useInvalidateRuns() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: RUNS });
}

/** What the editor saves. */
export interface AgentDraft {
  name: string;
  icon: string;
  systemPrompt: string;
  defaultTask: string;
  model: string;
}

/** Creates an agent, or updates `existing`, keeping the settings the editor doesn't show. */
export function useSaveAgent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ draft, existing }: { draft: AgentDraft; existing: Agent | null }) => {
      const task = draft.defaultTask.trim() || null;
      return existing?.id != null
        ? ipc.updateAgent(
            existing.id,
            draft.name.trim(),
            draft.icon,
            draft.systemPrompt,
            task,
            draft.model,
            existing.enable_file_read,
            existing.enable_file_write,
            existing.enable_network,
            existing.hooks ?? null,
          )
        : ipc.createAgent(
            draft.name.trim(),
            draft.icon,
            draft.systemPrompt,
            task,
            draft.model,
            null,
            null,
            null,
            null,
          );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: AGENTS }),
  });
}

export function useDeleteAgent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (agent: Agent) => ipc.deleteAgent(agent.id ?? 0),
    onSettled: () => queryClient.invalidateQueries({ queryKey: AGENTS }),
  });
}

/** Asks for a file and imports the agent in it; resolves to null when cancelled. */
export function useImportAgent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const path = await pickJsonFile();
      return path ? ipc.importAgentFromFile(path) : null;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: AGENTS }),
  });
}

/** Asks where to save, then writes the agent there; resolves to the path, or null when cancelled. */
export function useExportAgent() {
  return useMutation({
    mutationFn: async (agent: Agent) => {
      const name = `${agent.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.noir-agent.json`;
      const path = await pickJsonSavePath(name);
      if (path) await ipc.exportAgentToFile(agent.id ?? 0, path);
      return path;
    },
  });
}
