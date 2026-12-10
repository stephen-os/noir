import { MCPManager } from "@/components/MCPManager";
import { go } from "@/shared/navigation";

/** Claude Code's MCP servers. */
export function McpView() {
  return <MCPManager onBack={() => go("code")} />;
}
