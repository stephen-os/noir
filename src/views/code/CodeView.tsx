import { AgentGrid } from "@/features/agents";
import { useNotificationPrefs } from "@/features/app-settings";
import { addPickedFolder, useWorkspaces } from "@/features/workspaces";
import { logError } from "@/shared/lib/logError";

/** The agent cards. New cards open in the selected workspace. */
export function CodeView() {
  const cwd = useWorkspaces((s) => s.selectedPath);
  const highlight = useNotificationPrefs().card_highlight;
  return (
    <AgentGrid
      cwd={cwd ?? undefined}
      highlight={highlight}
      onPickFolder={() => void addPickedFolder().catch(logError("pick folder"))}
    />
  );
}
