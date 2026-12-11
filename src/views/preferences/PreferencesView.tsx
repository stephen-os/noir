import { StorageTab } from "@/components/StorageTab";
import {
  AppearanceSection,
  ClaudeBinarySection,
  NotificationsSection,
  ProxySection,
} from "@/features/app-settings";
import { ViewLayout } from "@/shared/components/ViewLayout";

/** noir's own preferences, kept in ~/.noir/prefs.json; plus the saved-agents database. */
export function PreferencesView() {
  return (
    <ViewLayout title="Preferences" description="noir's own settings, in ~/.noir/prefs.json">
      <AppearanceSection />
      <NotificationsSection />
      <ClaudeBinarySection />
      <ProxySection />
      <StorageTab />
    </ViewLayout>
  );
}
