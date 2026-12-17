import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ipc, type Agent, type AgentRun } from "@/platform/ipc";
import { pickJsonFile, pickJsonSavePath } from "@/platform/window";
import { useChange } from "@/shared/hooks/useChange";

const AGENTS = ["saved-agents"];
const RUNS = ["saved-agent-runs"];

export function useSavedAgents() {
  return useQuery({ queryKey: AGENTS, queryFn: () => ipc.savedAgentsList() });
}

/** Past and running runs, newest first; re-read every 2 s while one is running. */
export function useAgentRuns() {
  return useQuery({
    queryKey: RUNS,
    queryFn: () => ipc.savedAgentRunsList(null),
    refetchInterval: (query) =>
      query.state.data?.some((r) => r.status === "running") ? 2000 : false,
  });
}

/** A run's output: its transcript once it has one, else what it printed so far. */
export function useRunOutput(run: AgentRun) {
  return useQuery({
    queryKey: [...RUNS, run.id, "output"],
    queryFn: () => ipc.savedAgentRunsOutput(run.id ?? 0),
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
  return useChange(AGENTS, ({ draft, existing }: { draft: AgentDraft; existing: Agent | null }) => {
    const fields = {
      name: draft.name.trim(),
      icon: draft.icon,
      system_prompt: draft.systemPrompt,
      default_task: draft.defaultTask.trim() || null,
      model: draft.model,
    };
    return existing?.id != null
      ? ipc.savedAgentsUpdate(existing.id, {
          ...fields,
          enable_file_read: existing.enable_file_read,
          enable_file_write: existing.enable_file_write,
          enable_network: existing.enable_network,
          hooks: existing.hooks ?? null,
        })
      : ipc.savedAgentsCreate({
          ...fields,
          enable_file_read: null,
          enable_file_write: null,
          enable_network: null,
          hooks: null,
        });
  });
}

export function useDeleteAgent() {
  return useChange(AGENTS, (agent: Agent) => ipc.savedAgentsDelete(agent.id ?? 0));
}

/** Asks for a file and imports the agent in it; resolves to null when cancelled. */
export function useImportAgent() {
  return useChange(AGENTS, async () => {
    const path = await pickJsonFile();
    return path ? ipc.savedAgentsImport(path) : null;
  });
}

/** Asks where to save, then writes the agent there; resolves to the path, or null when cancelled. */
export function useExportAgent() {
  return useMutation({
    mutationFn: async (agent: Agent) => {
      const name = `${agent.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.noir-agent.json`;
      const path = await pickJsonSavePath(name);
      if (path) await ipc.savedAgentsExport(agent.id ?? 0, path);
      return path;
    },
  });
}
