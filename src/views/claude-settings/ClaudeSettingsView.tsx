import { ClaudeSettingsEditor } from "@/features/claude-settings";
import { ViewLayout } from "@/shared/components/ViewLayout";

/** Claude Code's ~/.claude/settings.json: general options, permissions, environment, advanced. */
export function ClaudeSettingsView() {
  return (
    <ViewLayout
      title="Claude settings"
      description="Claude Code's ~/.claude/settings.json, for every project. Each section saves on its own."
    >
      <ClaudeSettingsEditor />
    </ViewLayout>
  );
}
