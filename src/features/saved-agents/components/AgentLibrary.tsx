import { useState } from "react";
import { Download, Pencil, Play, Plus, Trash2, Upload } from "lucide-react";
import type { Agent } from "@/platform/ipc";
import { ConfirmDialog, type Confirmation } from "@/shared/components/ConfirmDialog";
import { EmptyState } from "@/shared/components/EmptyState";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingState } from "@/shared/components/LoadingState";
import { Section } from "@/shared/components/Section";
import { ViewLayout } from "@/shared/components/ViewLayout";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { modelName } from "../model";
import {
  useAgentRuns,
  useDeleteAgent,
  useExportAgent,
  useImportAgent,
  useSavedAgents,
} from "../savedAgents.queries";
import { showScreen } from "../savedAgents.store";
import { AgentIcon } from "./AgentIcon";
import { AgentRunsList } from "./AgentRunsList";

/** Your saved agents, with run, edit, export and delete, and their recent runs. */
export function AgentLibrary() {
  const agents = useSavedAgents();
  const runs = useAgentRuns();
  const remove = useDeleteAgent();
  const exportAgent = useExportAgent();
  const importAgent = useImportAgent();
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const failure = remove.error ?? exportAgent.error ?? importAgent.error;

  const askDelete = (agent: Agent) =>
    setConfirmation({
      title: `Delete ${agent.name}?`,
      description: "This can't be undone.",
      confirmLabel: "Delete",
      onConfirm: () => remove.mutate(agent),
    });

  return (
    <ViewLayout
      title="Saved agents"
      description="Reusable system prompts that run a task in a folder with `claude -p`."
      actions={
        <>
          <Button size="sm" variant="outline" onClick={() => importAgent.mutate()}>
            <Upload className="h-3.5 w-3.5 mr-1.5" /> Import
          </Button>
          <Button size="sm" onClick={() => showScreen({ kind: "edit", agentId: null })}>
            <Plus className="h-3.5 w-3.5 mr-1.5" /> New agent
          </Button>
        </>
      }
    >
      {failure && <p className="text-sm text-destructive">{failure.message}</p>}
      {agents.error ? (
        <ErrorState
          title="Couldn't read your agents"
          error={agents.error}
          onRetry={agents.refetch}
        />
      ) : !agents.data ? (
        <LoadingState />
      ) : agents.data.length === 0 ? (
        <EmptyState
          title="No saved agents"
          description="Create one with New agent, or import one."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {agents.data.map((agent) => (
            <Card key={agent.id} className="p-4 space-y-3">
              <div className="flex items-start gap-3">
                <AgentIcon name={agent.icon} className="h-5 w-5 mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{agent.name}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {modelName(agent.model)}
                    {agent.default_task && ` · ${agent.default_task}`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  onClick={() => showScreen({ kind: "run", agentId: agent.id ?? 0 })}
                >
                  <Play className="h-3.5 w-3.5 mr-1.5" /> Run
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  title="Edit"
                  onClick={() => showScreen({ kind: "edit", agentId: agent.id ?? null })}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  title="Export to a file"
                  onClick={() => exportAgent.mutate(agent)}
                >
                  <Download className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 text-destructive hover:text-destructive"
                  title="Delete"
                  onClick={() => askDelete(agent)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      {runs.data && runs.data.length > 0 && (
        <Section title="Recent runs">
          <AgentRunsList
            runs={runs.data}
            onOpen={(run) => showScreen({ kind: "viewRun", runId: run.id ?? 0 })}
          />
        </Section>
      )}
      <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </ViewLayout>
  );
}
