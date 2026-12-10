import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { X } from "lucide-react";
import { logError } from "@/lib/logError";

interface SessionStatus {
  session_id: string;
  project: string;
  title: string;
  last_modified_ms: number;
  message_count: number;
  state: "active" | "idle";
  attention: boolean;
}

/**
 * Compact always-on-top status widget rendered in the "floating" window.
 * Draggable via the header. Mirrors the dashboard's live status feed.
 */
export function FloatingWidget() {
  const [sessions, setSessions] = useState<SessionStatus[]>([]);

  useEffect(() => {
    invoke<SessionStatus[]>("get_agent_statuses")
      .then(setSessions)
      .catch(logError("get_agent_statuses"));
    const un = listen<SessionStatus[]>("status:update", (ev) => setSessions(ev.payload));
    return () => {
      un.then((f) => f());
    };
  }, []);

  const active = sessions.filter((s) => s.state === "active").length;
  const attention = sessions.filter((s) => s.attention).length;
  const top = sessions.slice(0, 5);

  return (
    <div className="h-screen w-screen flex flex-col bg-zinc-950/95 text-zinc-100 text-xs select-none overflow-hidden border border-zinc-800">
      <div
        data-tauri-drag-region
        className="flex items-center justify-between px-3 py-2 border-b border-zinc-800 cursor-move"
      >
        <span className="font-semibold tracking-wide">Noir</span>
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-green-500" />
            {active}
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            {attention}
          </span>
          <button
            onClick={() => getCurrentWindow().hide()}
            className="text-zinc-500 hover:text-zinc-200"
            title="Hide widget"
          >
            <X size={12} />
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-auto p-2 space-y-1">
        {top.length === 0 && <div className="text-zinc-500 px-1">No active sessions.</div>}
        {top.map((s) => (
          <div
            key={s.session_id}
            className="flex items-center gap-2 px-1 py-1 rounded hover:bg-zinc-900"
          >
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${
                s.attention
                  ? "bg-amber-500"
                  : s.state === "active"
                    ? "bg-green-500 animate-pulse"
                    : "bg-zinc-600"
              }`}
            />
            <span className="truncate">{s.title}</span>
          </div>
        ))}
        {sessions.length > top.length && (
          <div className="text-zinc-500 px-1">+{sessions.length - top.length} more</div>
        )}
      </div>
    </div>
  );
}
