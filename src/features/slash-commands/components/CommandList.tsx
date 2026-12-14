import { useState } from "react";
import { Plus, Search } from "lucide-react";
import type { SlashCommand } from "@/platform/ipc";
import { ConfirmDialog, type Confirmation } from "@/shared/components/ConfirmDialog";
import { InlineError } from "@/shared/components/InlineError";
import { QueryState } from "@/shared/components/QueryState";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { useDeleteCommand, useSlashCommands } from "../commands.queries";
import { groupCommands, visibleCommands, type ScopeFilter } from "../model";
import { CommandEditor } from "./CommandEditor";
import { CommandRow } from "./CommandRow";

/**
 * Your slash commands, and the project's when `projectPath` is set: search,
 * filter by scope, create, edit and delete.
 */
export function CommandList({ projectPath }: { projectPath: string | null }) {
  const commands = useSlashCommands(projectPath);
  const remove = useDeleteCommand(projectPath);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<ScopeFilter>("all");
  /** The command in the editor: null while it's closed, "new" for a new one. */
  const [editing, setEditing] = useState<SlashCommand | "new" | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  const askDelete = (command: SlashCommand) =>
    setConfirmation({
      title: `Delete ${command.full_command}?`,
      description: "Its file is deleted. This can't be undone.",
      confirmLabel: "Delete",
      onConfirm: () => remove.mutate(command),
    });

  const shown = visibleCommands(commands.data ?? [], projectPath ? scope : "all", query);

  return (
    <>
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search commands…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        {projectPath && (
          <Select value={scope} onValueChange={(value: ScopeFilter) => setScope(value)}>
            <SelectTrigger className="w-[150px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All commands</SelectItem>
              <SelectItem value="project">Project</SelectItem>
              <SelectItem value="user">User</SelectItem>
            </SelectContent>
          </Select>
        )}
        <Button size="sm" className="gap-2" onClick={() => setEditing("new")}>
          <Plus className="h-4 w-4" />
          New command
        </Button>
      </div>

      <InlineError error={remove.error} prefix="Couldn't delete" className="text-sm" />

      <QueryState
        query={commands}
        errorTitle="Couldn't load your commands"
        isEmpty={() => shown.length === 0}
        empty={{
          title: query ? "No commands match" : "No commands yet",
          description: query ? undefined : "Create one with New command.",
        }}
      >
        {() =>
          groupCommands(shown).map(([label, group]) => (
            <Card key={label} className="overflow-hidden">
              <div className="px-4 py-2 bg-muted/50 border-b">
                <h4 className="text-sm font-medium">{label}</h4>
              </div>
              <div className="divide-y">
                {group.map((command) => (
                  <CommandRow
                    key={command.id}
                    command={command}
                    onEdit={() => setEditing(command)}
                    onDelete={() => askDelete(command)}
                  />
                ))}
              </div>
            </Card>
          ))
        }
      </QueryState>

      {editing && (
        <CommandEditor
          command={editing === "new" ? null : editing}
          projectPath={projectPath}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </>
  );
}
