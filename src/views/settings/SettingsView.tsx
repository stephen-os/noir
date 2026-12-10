import { Settings } from "@/components/Settings";
import { go } from "@/shared/navigation";

/** noir's settings and Claude Code's configuration. */
export function SettingsView() {
  return <Settings onBack={() => go("code")} />;
}
