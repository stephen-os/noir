import { InlineError } from "@/shared/components/InlineError";
import { SaveButton } from "@/shared/components/SaveButton";
import { useSaveClaudeSettings } from "../claudeSettings.queries";
import type { Patch } from "../model";

/**
 * A section's own Save: enabled while the section has changes (`patch` isn't
 * empty), and showing why a save failed.
 */
export function SaveSection({ patch }: { patch: Patch }) {
  const save = useSaveClaudeSettings();
  const dirty = Object.keys(patch).length > 0;
  return (
    <div className="flex items-center gap-2 min-w-0">
      <InlineError error={save.error} truncate className="max-w-64" />
      <SaveButton
        size="sm"
        variant={dirty ? "default" : "outline"}
        pending={save.isPending}
        disabled={!dirty}
        onClick={() => save.mutate(patch)}
      />
    </div>
  );
}
