import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ipc, type SlashCommand } from "@/platform/ipc";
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
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ form, previous }: { form: CommandForm; previous: SlashCommand | null }) =>
      ipc.slashCommandSave(
        form.scope,
        form.name.trim(),
        form.namespace.trim() || null,
        form.content,
        form.description.trim() || null,
        form.allowedTools,
        // Always sent: a project command moved to user scope is found through it.
        projectPath,
        previous?.id ?? null,
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: COMMANDS }),
  });
}

export function useDeleteCommand(projectPath: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (command: SlashCommand) => ipc.slashCommandDelete(command.id, projectPath),
    onSettled: () => queryClient.invalidateQueries({ queryKey: COMMANDS }),
  });
}
