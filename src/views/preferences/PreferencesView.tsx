import { AGENT_NAMES } from "@/features/agents";
import {
  AgentNamesSection,
  AppearanceSection,
  ClaudeBinarySection,
  NotificationsSection,
  ProxySection,
  StorageSection,
} from "@/features/app-settings";
import { UpdatesSection } from "@/features/updates";
import { ViewLayout } from "@/shared/components/ViewLayout";

/** noir's own preferences, kept in ~/.noir/prefs.json; plus the saved-agents database. */
export function PreferencesView() {
  return (
    <ViewLayout title="Preferences" description="noir's own settings, in ~/.noir/prefs.json">
      <AppearanceSection />
      <NotificationsSection />
      <AgentNamesSection defaults={AGENT_NAMES} />
      <ClaudeBinarySection />
      <ProxySection />
      <UpdatesSection />
      <StorageSection />
    </ViewLayout>
  );
}
