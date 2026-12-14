import { useState } from "react";
import { HooksEditor } from "@/components/HooksEditor";
import {
  AgentEditor,
  AgentLibrary,
  RunView,
  RunViewer,
  showLibrary,
  useAgentRuns,
  useSavedAgents,
  useSavedAgentsScreen,
} from "@/features/saved-agents";
import { useWorkspaces } from "@/features/workspaces";
import { LoadingState } from "@/shared/components/LoadingState";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/tabs";

/** A folder's own hooks: shared (`.claude/settings.json`) and yours (`settings.local.json`). */
function FolderHooks({ folder }: { folder: string }) {
  const [tab, setTab] = useState("project");
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList>
        <TabsTrigger value="project">Project</TabsTrigger>
        <TabsTrigger value="local">Local (only you)</TabsTrigger>
      </TabsList>
      <TabsContent value="project">
        <HooksEditor projectPath={folder} scope="project" className="border-0" />
      </TabsContent>
      <TabsContent value="local">
        <HooksEditor projectPath={folder} scope="local" className="border-0" />
      </TabsContent>
    </Tabs>
  );
}

/** Saved agents: the library, the editor, a run, or a past run. */
export function SavedAgentsView() {
  const screen = useSavedAgentsScreen((s) => s.screen);
  const agents = useSavedAgents();
  const runs = useAgentRuns();
  const workspace = useWorkspaces((s) => s.selectedPath);

  if (screen.kind === "library") return <AgentLibrary />;
  if (screen.kind === "viewRun") {
    const run = runs.data?.find((r) => r.id === screen.runId);
    if (!run) return runs.isPending ? <LoadingState /> : <AgentLibrary />;
    return <RunViewer run={run} onBack={showLibrary} />;
  }
  if (!agents.data) return <LoadingState />;
  const agent = agents.data.find((a) => a.id === screen.agentId) ?? null;
  if (screen.kind === "edit") {
    return <AgentEditor key={agent?.id ?? "new"} agent={agent} onDone={showLibrary} />;
  }
  if (!agent) return <AgentLibrary />;
  return (
    <RunView
      key={agent.id}
      agent={agent}
      defaultFolder={workspace}
      onBack={showLibrary}
      hooksEditor={(folder) => <FolderHooks folder={folder} />}
    />
  );
}
