import { Plus } from "lucide-react";
import { baseName } from "@/shared/lib/paths";
import { Button } from "@/shared/ui/button";

/** Above the cards: how many there are and where new ones open, a status note, and the add buttons. */
export function AgentGridToolbar({
  count,
  cwd,
  note,
  onAddTerminal,
  onAddAgent,
}: {
  count: number;
  cwd?: string;
  note: string | null;
  onAddTerminal: () => void;
  onAddAgent: () => void;
}) {
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 border-b border-border/50">
      <span className="text-xs text-muted-foreground truncate">
        {count} card{count === 1 ? "" : "s"}
        {cwd ? ` · ${baseName(cwd)}` : ""}
      </span>
      {note && <span className="text-xs text-primary/80 truncate">· {note}</span>}
      <div className="flex-1" />
      <Button
        variant="ghost"
        size="sm"
        className="h-6 px-2 text-xs"
        title="A plain PowerShell card, without claude"
        onClick={onAddTerminal}
      >
        <Plus size={12} className="mr-1" /> Terminal
      </Button>
      <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={onAddAgent}>
        <Plus size={12} className="mr-1" /> Agent
      </Button>
    </div>
  );
}
