import { AlertTriangle, Clock, Trash2 } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import { commandWarnings, type EditableHookCommand } from "../model";

/** One hook command: the command line, its timeout, remove, and warnings about what it could do. */
export function CommandRow({
  command,
  onChange,
  onRemove,
}: {
  command: EditableHookCommand;
  onChange: (patch: Partial<EditableHookCommand>) => void;
  onRemove: () => void;
}) {
  const warnings = commandWarnings(command.command);
  return (
    <div className="space-y-2">
      <Textarea
        placeholder="The command to run, e.g. powershell -NoProfile -File C:\hooks\check.ps1"
        value={command.command}
        onChange={(e) => onChange({ command: e.target.value })}
        className="font-mono text-sm min-h-[72px]"
      />
      <div className="flex items-center gap-2">
        <Clock className="h-3 w-3 text-muted-foreground" />
        <Input
          type="number"
          min={1}
          placeholder="60"
          value={command.timeout ?? ""}
          onChange={(e) =>
            onChange({ timeout: e.target.value ? Number.parseInt(e.target.value, 10) : undefined })
          }
          className="w-20 h-8"
        />
        <span className="text-xs text-muted-foreground flex-1">seconds before it's stopped</span>
        {command.shell && (
          <span
            className="text-xs text-muted-foreground"
            title="The shell that runs this command (the hook's shell setting)"
          >
            Runs in {command.shell === "powershell" ? "PowerShell" : "Bash"}
          </span>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 hover:text-destructive"
          title="Remove"
          onClick={onRemove}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      {warnings.length > 0 && (
        <div className="flex items-start gap-2 p-2 rounded-md bg-warning/10 text-xs text-warning">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{warnings.join(". ")}.</span>
        </div>
      )}
    </div>
  );
}
