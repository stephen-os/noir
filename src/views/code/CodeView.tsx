import { AgentGrid } from "@/features/agents";
import { useNotificationPrefs, useTerminalText } from "@/features/app-settings";
import { addPickedFolder, useWorkspaces } from "@/features/workspaces";
import { logError } from "@/shared/lib/logError";
import { trimInThreads } from "../actions";

/**
 * The agent cards. New cards open in the selected workspace. They wait for the
 * terminal text settings, so they start at their final size: a resize while claude
 * prints its resumed conversation garbles it.
 */
export function CodeView() {
  const cwd = useWorkspaces((s) => s.selectedPath);
  const highlight = useNotificationPrefs().card_highlight;
  const text = useTerminalText();
  if (!text) return null;
  return (
    <AgentGrid
      cwd={cwd ?? undefined}
      highlight={highlight}
      text={text}
      onPickFolder={() => void addPickedFolder().catch(logError("pick folder"))}
      onTrim={(card) => card.sessionId && trimInThreads(card.sessionId)}
    />
  );
}
