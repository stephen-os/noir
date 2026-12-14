import { CommandList } from "@/features/slash-commands";
import { useWorkspaces } from "@/features/workspaces";
import { ViewLayout } from "@/shared/components/ViewLayout";
import { baseName } from "@/shared/lib/paths";

/** Claude Code's custom slash commands: yours, and the selected workspace's. */
export function CommandsView() {
  const projectPath = useWorkspaces((s) => s.selectedPath);
  return (
    <ViewLayout
      title="Slash commands"
      description={
        projectPath
          ? `Yours in ~/.claude/commands, and ${baseName(projectPath)}'s in .claude/commands`
          : "Yours in ~/.claude/commands. Select a workspace to see its project commands too."
      }
    >
      <CommandList projectPath={projectPath} />
    </ViewLayout>
  );
}
