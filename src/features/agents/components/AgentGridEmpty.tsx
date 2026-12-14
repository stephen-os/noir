import { Bot, FolderOpen, Plus } from "lucide-react";
import { baseName } from "@/shared/lib/paths";
import { Button } from "@/shared/ui/button";

/** No cards yet: open a folder first, or start an agent in the selected one. */
export function AgentGridEmpty({
  cwd,
  onPickFolder,
  onAddAgent,
}: {
  cwd?: string;
  onPickFolder: () => void;
  onAddAgent: () => void;
}) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center text-muted-foreground gap-3 p-3">
      <Bot size={28} className="opacity-50" />
      {cwd ? (
        <>
          <div className="text-sm">No cards yet in {baseName(cwd)}.</div>
          <Button variant="outline" size="sm" className="h-7 text-xs" onClick={onAddAgent}>
            <Plus size={13} className="mr-1" /> New agent
          </Button>
        </>
      ) : (
        <>
          <div className="text-sm">Pick a project folder to start.</div>
          <Button variant="outline" size="sm" className="h-7 text-xs" onClick={onPickFolder}>
            <FolderOpen size={13} className="mr-1" /> Open folder
          </Button>
        </>
      )}
    </div>
  );
}
