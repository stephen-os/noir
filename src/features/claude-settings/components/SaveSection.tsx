import { Loader2, Save } from "lucide-react";
import { InlineError } from "@/shared/components/InlineError";
import { Button } from "@/shared/ui/button";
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
      <Button
        size="sm"
        variant={dirty ? "default" : "outline"}
        disabled={!dirty || save.isPending}
        onClick={() => save.mutate(patch)}
      >
        {save.isPending ? (
          <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
        ) : (
          <Save className="h-3.5 w-3.5 mr-1.5" />
        )}
        Save
      </Button>
    </div>
  );
}
