import { useEffect, useState } from "react";
import { Bot } from "lucide-react";
import { api, type Agent } from "@/lib/api";

/**
 * Agent mode — roster of saved Claude Code agent definitions (from the agents
 * DB). Read-only for now; running/editing wires in a later pass.
 */
export function AgentsMode() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .listAgents()
      .then(setAgents)
      .catch(() => setAgents([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="h-full flex flex-col bg-[#0a0a0c]">
      <div className="px-4 py-2 border-b border-border/50">
        <h2 className="text-sm font-semibold">Agents</h2>
      </div>
      <div className="flex-1 overflow-auto p-3 space-y-2">
        {loading && <div className="text-sm text-muted-foreground">Loading…</div>}
        {!loading && agents.length === 0 && (
          <div className="text-sm text-muted-foreground">
            No saved agents yet. Agent definitions created in noir will show here.
          </div>
        )}
        {agents.map((a) => (
          <div
            key={a.id ?? a.name}
            className="flex items-start gap-3 rounded-lg border border-border/50 bg-card px-3 py-2"
          >
            <Bot size={16} className="text-muted-foreground mt-0.5 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium truncate">{a.name}</div>
              <div className="text-xs text-muted-foreground truncate">{a.model}</div>
              <div className="text-xs text-muted-foreground mt-1 line-clamp-2">{a.system_prompt}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
