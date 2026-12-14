import { McpServerList } from "@/features/mcp";
import { useWorkspaces } from "@/features/workspaces";
import { ViewLayout } from "@/shared/components/ViewLayout";
import { baseName } from "@/shared/lib/paths";

/** Claude Code's MCP servers: yours, and the selected workspace's. */
export function McpView() {
  const projectPath = useWorkspaces((s) => s.selectedPath);
  return (
    <ViewLayout
      title="MCP servers"
      description={
        projectPath
          ? `The servers Claude Code uses in ${baseName(projectPath)}`
          : "Your user servers. Select a workspace to see a project's servers too."
      }
    >
      <McpServerList projectPath={projectPath} />
    </ViewLayout>
  );
}
