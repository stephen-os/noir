import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ArrowLeft, RefreshCw, Bot } from "lucide-react";
import { StatusDot } from "@/shared/components/StatusDot";

interface SessionStatus {
  session_id: string;
  project: string;
  title: string;
  last_modified_ms: number;
  message_count: number;
  state: "active" | "idle";
  attention: boolean;
}

function relativeTime(ms: number): string {
  const diff = Date.now() - ms;
  const s = Math.max(0, Math.floor(diff / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function decodeProject(name: string): string {
  // ~/.claude/projects dir names encode the absolute path with dashes.
  const parts = name.split("-").filter(Boolean);
  return parts.slice(-2).join("/") || name;
}

function SessionState({ state, attention }: { state: string; attention: boolean }) {
  const label = attention ? "needs you" : state === "active" ? "active" : "idle";
  return (
    <span className="flex items-center gap-1.5 shrink-0">
      <StatusDot
        status={attention ? "needs-you" : state === "active" ? "active" : "idle"}
        className="h-2.5 w-2.5"
      />
      <span className="text-[10px] uppercase tracking-wide text-muted-foreground w-16">
        {label}
      </span>
    </span>
  );
}

/**
 * The Dashboard: live status of every Claude Code session, from the read-only
 * JSONL watcher (`status:update` events). The amber "needs you" state needs
 * noir's status hooks (the Hooks view).
 */
export function DashboardView({
  onBack,
  onJump,
  detectionOff,
  onOpenHooks,
}: {
  onBack: () => void;
  onJump?: (sessionId: string) => void;
  /** noir's status hooks aren't installed, so nothing can show as needing you. */
  detectionOff?: boolean;
  onOpenHooks?: () => void;
}) {
  const [sessions, setSessions] = useState<SessionStatus[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    try {
      const s = await invoke<SessionStatus[]>("get_agent_statuses");
      setSessions(s);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
    const un = listen<SessionStatus[]>("status:update", (ev) => {
      setSessions(ev.payload);
      setLoading(false);
    });
    return () => {
      un.then((f) => f());
    };
  }, []);

  const active = sessions.filter((s) => s.state === "active").length;
  const attention = sessions.filter((s) => s.attention).length;

  return (
    <div className="h-full flex flex-col bg-background">
      <div className="flex items-center gap-3 px-4 py-2 border-b border-border/50">
        <button onClick={onBack} className="p-1 rounded hover:bg-accent/50" title="Back">
          <ArrowLeft size={16} />
        </button>
        <h2 className="text-sm font-semibold">Dashboard</h2>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <StatusDot status="active" /> {active} active
          </span>
          <span className="flex items-center gap-1">
            <StatusDot status="needs-you" className="animate-none" /> {attention} need you
          </span>
          <span>{sessions.length} total</span>
        </div>
        <div className="flex-1" />
        <button onClick={refresh} className="p-1 rounded hover:bg-accent/50" title="Refresh">
          <RefreshCw size={14} />
        </button>
      </div>

      {detectionOff && (
        <div className="flex items-center gap-2 px-4 py-1.5 border-b border-border/40 text-xs text-muted-foreground">
          <span>Needs-you detection is off, so no agent shows as needing you.</span>
          <button onClick={onOpenHooks} className="underline hover:text-foreground">
            Turn it on in Hooks
          </button>
        </div>
      )}

      <div className="flex-1 overflow-auto p-3 space-y-2">
        {loading && <div className="text-sm text-muted-foreground">Loading…</div>}
        {!loading && sessions.length === 0 && (
          <div className="text-sm text-muted-foreground">
            No Claude Code sessions found in ~/.claude/projects.
          </div>
        )}
        {sessions.map((s) => (
          <div
            key={s.session_id}
            onClick={() => onJump?.(s.session_id)}
            className={`flex items-center gap-3 rounded-lg border border-border/50 bg-card px-3 py-2 ${
              onJump ? "cursor-pointer hover:border-primary/50 hover:bg-white/5" : ""
            }`}
            title={onJump ? "Jump to this agent's card" : undefined}
          >
            <SessionState state={s.state} attention={s.attention} />
            <Bot size={16} className="text-muted-foreground shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm">{s.title}</div>
              <div className="truncate text-xs text-muted-foreground">
                {decodeProject(s.project)}
              </div>
            </div>
            <div className="text-right text-xs text-muted-foreground shrink-0">
              <div>{relativeTime(s.last_modified_ms)}</div>
              <div>{s.message_count} msgs</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
