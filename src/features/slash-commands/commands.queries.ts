import { useQuery } from "@tanstack/react-query";
import { ipc, type SlashCommand } from "@/platform/ipc";
import { useChange } from "@/shared/hooks/useChange";
import type { CommandForm } from "./model";

const COMMANDS = ["slash-commands"];

/** Your user commands, plus the project's when `projectPath` is set. */
export function useSlashCommands(projectPath: string | null) {
  return useQuery({
    queryKey: [...COMMANDS, projectPath],
    queryFn: () => ipc.slashCommandsList(projectPath),
  });
}

/** Saves the form; `previous` is the command being edited, so a rename moves its file. */
export function useSaveCommand(projectPath: string | null) {
  return useChange(
    COMMANDS,
    ({ form, previous }: { form: CommandForm; previous: SlashCommand | null }) =>
      ipc.slashCommandSave({
        scope: form.scope,
        name: form.name.trim(),
        namespace: form.namespace.trim() || null,
        content: form.content,
        description: form.description.trim() || null,
        allowed_tools: form.allowedTools,
        // Always sent: a project command moved to user scope is found through it.
        project_path: projectPath,
        previous_id: previous?.id ?? null,
      }),
  );
}

export function useDeleteCommand(projectPath: string | null) {
  return useChange(COMMANDS, (command: SlashCommand) =>
    ipc.slashCommandDelete(command.id, projectPath),
  );
}
