import { X } from "lucide-react";
import { hideWindow } from "@/platform/window";
import { StatusDot } from "@/shared/components/StatusDot";
import { logError } from "@/shared/lib/logError";
import { statusOf } from "../model";
import { useSessionStatuses } from "../status.queries";
import { StatusLegend } from "./StatusLegend";

const SHOWN = 5;

/** The always-on-top floating widget: the counts, the newest sessions, and a hide button. Drag it by the header. */
export function StatusWidget() {
  const statuses = useSessionStatuses();
  const sessions = statuses.data ?? [];
  const shown = sessions.slice(0, SHOWN);

  return (
    <div className="h-screen w-screen flex flex-col bg-background/95 text-foreground text-xs select-none overflow-hidden border border-border">
      <div
        data-tauri-drag-region
        className="flex items-center justify-between px-3 py-2 border-b border-border cursor-move"
      >
        <span className="font-semibold tracking-wide">Noir</span>
        <span className="flex items-center gap-2">
          <StatusLegend sessions={sessions} compact />
          <button
            onClick={() => void hideWindow().catch(logError("hide widget"))}
            className="text-muted-foreground hover:text-foreground"
            title="Hide widget"
          >
            <X size={12} />
          </button>
        </span>
      </div>
      <div className="flex-1 overflow-auto p-2 space-y-1">
        {statuses.isError && (
          <div className="px-1 text-destructive">Couldn't read the sessions.</div>
        )}
        {statuses.isSuccess && sessions.length === 0 && (
          <div className="px-1 text-muted-foreground">No sessions yet.</div>
        )}
        {shown.map((s) => (
          <div
            key={s.session_id}
            className="flex items-center gap-2 px-1 py-1 rounded hover:bg-accent/50"
          >
            <StatusDot status={statusOf(s)} />
            <span className="truncate">{s.title}</span>
          </div>
        ))}
        {sessions.length > shown.length && (
          <div className="px-1 text-muted-foreground">+{sessions.length - shown.length} more</div>
        )}
      </div>
    </div>
  );
}
