import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ArrowLeft, RefreshCw, Bot } from "lucide-react";
import { getPrefs, setPrefs, type NoirPrefs } from "@/lib/noirPrefs";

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

function StatusDot({ state, attention }: { state: string; attention: boolean }) {
  const color = attention ? "bg-amber-500" : state === "active" ? "bg-green-500" : "bg-zinc-500";
  const label = attention ? "needs you" : state === "active" ? "active" : "idle";
  return (
    <span className="flex items-center gap-1.5 shrink-0">
      <span
        className={`h-2.5 w-2.5 rounded-full ${color} ${state === "active" ? "animate-pulse" : ""}`}
      />
      <span className="text-[10px] uppercase tracking-wide text-muted-foreground w-16">
        {label}
      </span>
    </span>
  );
}

/**
 * Agents dashboard — live status of every Claude Code session, derived from the
 * read-only JSONL watcher (`status:update` events). The amber "needs you" state
 * is wired but only lights up once hook-based detection is enabled.
 */
export function DashboardView({
  onBack,
  onJump,
}: {
  onBack: () => void;
  onJump?: (sessionId: string) => void;
}) {
  const [sessions, setSessions] = useState<SessionStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [hooksOn, setHooksOn] = useState<boolean | null>(null);
  const [prefs, setPrefsState] = useState<NoirPrefs>(getPrefs());
  const updatePref = (patch: Partial<NoirPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefsState(next);
    setPrefs(next);
  };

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

  useEffect(() => {
    invoke<boolean>("status_hooks_installed")
      .then(setHooksOn)
      .catch(() => setHooksOn(false));
  }, []);

  const toggleHooks = async () => {
    try {
      if (hooksOn) {
        await invoke("uninstall_status_hooks");
        setHooksOn(false);
      } else {
        await invoke("install_status_hooks");
        setHooksOn(true);
      }
    } catch {
      /* ignore */
    }
  };

  const active = sessions.filter((s) => s.state === "active").length;
  const attention = sessions.filter((s) => s.attention).length;

  return (
    <div className="h-full flex flex-col bg-background">
      <div className="flex items-center gap-3 px-4 py-2 border-b border-border/50">
        <button onClick={onBack} className="p-1 rounded hover:bg-accent/50" title="Back">
          <ArrowLeft size={16} />
        </button>
        <h2 className="text-sm font-semibold">Agents</h2>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-green-500" /> {active} active
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" /> {attention} need you
          </span>
          <span>{sessions.length} total</span>
        </div>
        <div className="flex-1" />
        <button
          onClick={toggleHooks}
          className={`px-2 py-1 rounded-md text-xs ${
            hooksOn ? "bg-green-500/15 text-green-400" : "bg-white/5 hover:bg-white/10"
          }`}
          title="Install/remove Claude Code hooks in ~/.claude for live needs-you detection"
        >
          {hooksOn === null ? "…" : hooksOn ? "● Live detection on" : "Enable live detection"}
        </button>
        <button onClick={refresh} className="p-1 rounded hover:bg-accent/50" title="Refresh">
          <RefreshCw size={14} />
        </button>
      </div>

      <div className="flex items-center gap-4 px-4 py-1.5 border-b border-border/40 text-xs text-muted-foreground">
        <span>On needs-you:</span>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={prefs.cardHighlight}
            onChange={(e) => updatePref({ cardHighlight: e.target.checked })}
          />
          highlight card
        </label>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={prefs.notify}
            onChange={(e) => updatePref({ notify: e.target.checked })}
          />
          desktop notification
        </label>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={prefs.tray}
            onChange={(e) => updatePref({ tray: e.target.checked })}
          />
          tray badge
        </label>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={prefs.notifyFinish}
            onChange={(e) => updatePref({ notifyFinish: e.target.checked })}
          />
          notify when finished
        </label>
      </div>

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
            <StatusDot state={s.state} attention={s.attention} />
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
