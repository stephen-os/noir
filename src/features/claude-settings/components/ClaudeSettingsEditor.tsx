import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingState } from "@/shared/components/LoadingState";
import { useClaudeSettings } from "../claudeSettings.queries";
import { asSettings, type Settings } from "../model";
import { AdvancedSection } from "./AdvancedSection";
import { EnvironmentSection } from "./EnvironmentSection";
import { GENERAL_KEYS, GeneralSection } from "./GeneralSection";
import { PermissionsSection } from "./PermissionsSection";

/** What a section edits, so it starts over only when that changes on disk. */
const slice = (settings: Settings, keys: string[]) =>
  JSON.stringify(keys.map((k) => settings[k] ?? null));

/**
 * ~/.claude/settings.json in sections, each with its own Save. A section is
 * reset from the file after it saves; the others keep their unsaved edits.
 */
export function ClaudeSettingsEditor() {
  const query = useClaudeSettings();
  if (query.error) {
    return (
      <ErrorState
        title="Couldn't read ~/.claude/settings.json"
        error={query.error}
        onRetry={query.refetch}
      />
    );
  }
  if (!query.data) return <LoadingState />;
  const settings = query.data;
  const permissions = asSettings(settings.permissions);
  return (
    <>
      <GeneralSection key={slice(settings, GENERAL_KEYS)} settings={settings} />
      <PermissionsSection key={slice(permissions, ["allow", "ask", "deny"])} settings={settings} />
      <EnvironmentSection key={slice(settings, ["env"])} settings={settings} />
      <AdvancedSection key={slice(settings, ["apiKeyHelper"])} settings={settings} />
    </>
  );
}
