import { Settings } from "@/components/Settings";
import { go } from "@/shared/navigation";

/** Claude Code's ~/.claude/settings.json: general options, permissions, environment, advanced. */
export function ClaudeSettingsView() {
  return <Settings onBack={() => go("code")} />;
}
