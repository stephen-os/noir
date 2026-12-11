import { AgentGrid } from "@/components/AgentGrid";
import { addPickedFolder, useWorkspaces } from "@/features/workspaces";
import { logError } from "@/shared/lib/logError";

/** The agent cards. New cards open in the selected workspace. */
export function CodeView() {
  const cwd = useWorkspaces((s) => s.selectedPath);
  return (
    <AgentGrid
      cwd={cwd ?? undefined}
      onPickWorkspace={() => void addPickedFolder().catch(logError("pick folder"))}
    />
  );
}
