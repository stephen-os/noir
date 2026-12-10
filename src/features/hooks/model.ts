import type { HookCommand, HookMatcher } from "@/types/hooks";
import { HooksManager } from "@/lib/hooksManager";

export interface EditableHookCommand extends HookCommand {
  id: string;
  /** For non-tool events: the matcher of the group this command came from. */
  matcher?: string;
}

/** noir's own status hook: managed from the Dashboard, and kept by the backend on save. */
export const isNoirHook = (hook: Partial<HookCommand>) =>
  String(hook?.command ?? "").includes("noir-hook");

/**
 * Flattens a non-tool event's matcher groups into the editor's command list,
 * keeping each group's matcher and leaving out noir's own hook. Legacy flat
 * command entries are accepted too.
 */
export function toEditableCommands(groups: unknown): EditableHookCommand[] {
  if (!Array.isArray(groups)) return [];
  return groups.flatMap((group: Partial<HookMatcher> & Partial<HookCommand>) =>
    Array.isArray(group?.hooks)
      ? group.hooks
          .filter((hook) => !isNoirHook(hook))
          .map((hook) => ({
            ...hook,
            ...(group.matcher ? { matcher: group.matcher } : {}),
            id: HooksManager.generateId(),
          }))
      : [{ ...(group as HookCommand), id: HooksManager.generateId() }],
  );
}

/** Writes each command back as its own matcher group, the shape Claude Code expects. */
export function toHookGroups(commands: EditableHookCommand[]): HookMatcher[] {
  return commands.map(({ id, matcher, ...hook }) => ({
    ...(matcher ? { matcher } : {}),
    hooks: [hook],
  }));
}
