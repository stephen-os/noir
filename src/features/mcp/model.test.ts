import { describe, expect, it } from "vitest";
import type { McpServer } from "@/platform/ipc";
import { groupByScope, parseArgs, scopesFor, serversFromJson } from "./model";

describe("parseArgs", () => {
  it("keeps quoted parts together and Windows paths intact", () => {
    expect(parseArgs(`server.js --root "C:\\My Files" -y`)).toEqual([
      "server.js",
      "--root",
      "C:\\My Files",
      "-y",
    ]);
    expect(parseArgs(`  --name 'a b'  `)).toEqual(["--name", "a b"]);
    expect(parseArgs("")).toEqual([]);
  });
});

describe("serversFromJson", () => {
  it("reads an mcpServers map and defaults the type to stdio", () => {
    const text = JSON.stringify({
      mcpServers: {
        fs: { command: "npx", args: ["fs"] },
        docs: { type: "http", url: "https://docs.example/mcp" },
      },
    });
    const servers = serversFromJson(text, "claude_desktop_config.json");
    expect(servers.map(([name]) => name)).toEqual(["fs", "docs"]);
    expect(JSON.parse(servers[0][1])).toEqual({ type: "stdio", command: "npx", args: ["fs"] });
    expect(JSON.parse(servers[1][1]).type).toBe("http");
  });

  it("names a single server after its file", () => {
    const [[name]] = serversFromJson(JSON.stringify({ command: "node" }), "memory.json");
    expect(name).toBe("memory");
  });

  it("explains files it can't use", () => {
    expect(() => serversFromJson("{nope", "x.json")).toThrow("valid JSON");
    expect(() => serversFromJson("[]", "x.json")).toThrow("JSON object");
    expect(() => serversFromJson("{}", "x.json")).toThrow("No MCP servers");
  });
});

describe("scopes", () => {
  it("offers project scopes only with a workspace", () => {
    expect(scopesFor(null)).toEqual(["user"]);
    expect(scopesFor("C:\\app")).toEqual(["local", "project", "user"]);
  });

  it("groups servers in order of precedence, skipping empty scopes", () => {
    const server = (name: string, scope: string) => ({ name, scope }) as McpServer;
    const groups = groupByScope([server("a", "user"), server("b", "local")]);
    expect(groups.map(([scope, list]) => [scope, list.map((s) => s.name)])).toEqual([
      ["local", ["b"]],
      ["user", ["a"]],
    ]);
  });
});
