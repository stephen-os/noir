import type { McpServer } from "@/platform/ipc";

export type Scope = "local" | "project" | "user";
export type Transport = "stdio" | "sse" | "http";

export const SCOPE_LABELS: Record<Scope, string> = {
  local: "Local (you, in this project)",
  project: "Project (shared via .mcp.json)",
  user: "User (every project)",
};

/** Local and project servers belong to a project, so they need a selected workspace. */
export function scopesFor(projectPath: string | null): Scope[] {
  return projectPath ? ["local", "project", "user"] : ["user"];
}

/** How one server import went. */
export interface ImportOutcome {
  name: string;
  success: boolean;
  error?: string | null;
}

/**
 * Splits a command line into arguments at spaces, keeping "quoted parts"
 * together. Backslashes are left alone, so Windows paths survive.
 */
export function parseArgs(text: string): string[] {
  const args: string[] = [];
  for (const match of text.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)) {
    args.push(match[1] ?? match[2] ?? match[3]);
  }
  return args;
}

/**
 * The servers in an imported JSON file, as `[name, config]` for `claude mcp add-json`:
 * an `mcpServers` map (Claude Desktop, `.mcp.json`), or one server named after the file.
 * A server without a `type` is stdio.
 */
export function serversFromJson(text: string, fileName: string): [string, string][] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("This file isn't valid JSON.");
  }
  const record = (v: unknown): v is Record<string, unknown> =>
    typeof v === "object" && v !== null && !Array.isArray(v);
  if (!record(data)) throw new Error("Expected a JSON object.");
  const servers = record(data.mcpServers)
    ? Object.entries(data.mcpServers)
    : "command" in data || "url" in data
      ? [[fileName.replace(/\.json$/i, ""), data] as const]
      : null;
  if (!servers) throw new Error("No MCP servers found: expected an mcpServers map or one server.");
  return servers.map(([name, config]) => [
    name,
    JSON.stringify({ type: "stdio", ...(config as object) }),
  ]);
}

/** Servers grouped by scope, in Claude Code's order of precedence. */
export function groupByScope(servers: McpServer[]): [Scope, McpServer[]][] {
  return (["local", "project", "user"] as const)
    .map((scope): [Scope, McpServer[]] => [scope, servers.filter((s) => s.scope === scope)])
    .filter(([, group]) => group.length > 0);
}
