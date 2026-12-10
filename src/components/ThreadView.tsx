import { useEffect, useState } from "react";
import { ArrowLeft, Wrench, CornerDownRight, SquareTerminal } from "lucide-react";
import { api } from "@/lib/api";
import type { Session } from "@/platform/ipc";

interface Part {
  kind: "text" | "tool" | "result";
  text: string;
  name?: string;
}

function truncate(s: string, n = 4000): string {
  return s.length > n ? s.slice(0, n) + "\n… (truncated)" : s;
}

/** Reduce a raw JSONL session entry to renderable parts (text / tool call / result). */
function renderEntry(e: any): { role: string; parts: Part[] } | null {
  const msg = e?.message;
  const role: string = msg?.role || e?.type || "";
  if (!role) return null;

  const parts: Part[] = [];
  const c = msg?.content;

  if (typeof c === "string") {
    if (c.trim()) parts.push({ kind: "text", text: c });
  } else if (Array.isArray(c)) {
    for (const b of c) {
      if (b?.type === "text" && typeof b.text === "string") {
        if (b.text.trim()) parts.push({ kind: "text", text: b.text });
      } else if (b?.type === "tool_use") {
        const input = b.input ?? {};
        let summary = "";
        if (input && typeof input === "object") {
          summary =
            input.command ??
            input.file_path ??
            input.path ??
            input.pattern ??
            input.description ??
            input.prompt ??
            "";
          if (!summary) {
            try {
              summary = JSON.stringify(input, null, 2);
            } catch {
              summary = "";
            }
          }
        }
        parts.push({ kind: "tool", name: b.name || "tool", text: String(summary) });
      } else if (b?.type === "tool_result") {
        const rc = b.content;
        let text = "";
        if (typeof rc === "string") text = rc;
        else if (Array.isArray(rc))
          text = rc.map((x) => (typeof x?.text === "string" ? x.text : "")).join("\n");
        parts.push({ kind: "result", text });
      }
    }
  }

  if (parts.length === 0) return null;
  return { role, parts };
}

export function ThreadView({
  session,
  onBack,
  onResume,
}: {
  session: Session | null;
  onBack: () => void;
  onResume?: () => void;
}) {
  const [entries, setEntries] = useState<any[] | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!session) {
      setEntries(null);
      return;
    }
    setLoading(true);
    api
      .loadSessionHistory(session.id, session.project_id)
      .then(setEntries)
      .catch(() => setEntries([]))
      .finally(() => setLoading(false));
  }, [session?.id, session?.project_id]);

  if (!session) {
    return (
      <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
        Select a session from the Workspaces sidebar to view its thread.
      </div>
    );
  }

  const rendered = (entries || [])
    .map(renderEntry)
    .filter((m): m is { role: string; parts: Part[] } => m !== null);

  return (
    <div className="h-full flex flex-col bg-background">
      <div className="flex items-center gap-3 px-4 py-2 border-b border-border/50">
        <button onClick={onBack} className="p-1 rounded hover:bg-accent/50" title="Back">
          <ArrowLeft size={16} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium truncate">{session.first_message || session.id}</div>
          <div className="text-[11px] text-muted-foreground truncate">{session.project_path}</div>
        </div>
        {onResume && (
          <button
            onClick={onResume}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs bg-white/5 hover:bg-white/10 shrink-0"
            title="Open a new agent card running `claude --resume` for this session"
          >
            <SquareTerminal size={13} /> Resume in a card
          </button>
        )}
      </div>
      <div className="flex-1 overflow-auto p-4 space-y-3">
        {loading && <div className="text-sm text-muted-foreground">Loading…</div>}
        {!loading && rendered.length === 0 && (
          <div className="text-sm text-muted-foreground">No messages in this session.</div>
        )}
        {rendered.map((m, i) => (
          <div
            key={i}
            className={`max-w-[85%] rounded-lg px-3 py-2 text-sm break-words ${
              m.role === "user"
                ? "ml-auto bg-primary/15 border border-primary/20"
                : "bg-white/5 border border-border/40"
            }`}
          >
            <div className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">
              {m.role}
            </div>
            <div className="space-y-2">
              {m.parts.map((p, j) => {
                if (p.kind === "text") {
                  return (
                    <div key={j} className="whitespace-pre-wrap">
                      {p.text}
                    </div>
                  );
                }
                if (p.kind === "tool") {
                  return (
                    <div
                      key={j}
                      className="rounded border border-border/40 bg-black/30 overflow-hidden"
                    >
                      <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] text-amber-300/90 border-b border-border/30">
                        <Wrench size={11} /> {p.name}
                      </div>
                      {p.text && (
                        <pre className="px-2 py-1 text-[11px] text-zinc-300 whitespace-pre-wrap overflow-x-auto font-mono">
                          {truncate(p.text, 1500)}
                        </pre>
                      )}
                    </div>
                  );
                }
                // result
                return (
                  <div
                    key={j}
                    className="rounded border border-border/30 bg-black/20 overflow-hidden"
                  >
                    <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] text-muted-foreground border-b border-border/20">
                      <CornerDownRight size={11} /> result
                    </div>
                    <pre className="px-2 py-1 text-[11px] text-zinc-400 whitespace-pre-wrap overflow-x-auto font-mono">
                      {truncate(p.text || "(empty)")}
                    </pre>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
