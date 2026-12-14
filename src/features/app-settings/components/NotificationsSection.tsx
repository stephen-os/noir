import { InlineError } from "@/shared/components/InlineError";
import { Section } from "@/shared/components/Section";
import { SettingRow } from "@/shared/components/SettingRow";
import { Switch } from "@/shared/ui/switch";
import type { FullNotificationPrefs } from "../model";
import { useNotificationPrefs, useSetNotificationPrefs } from "../notifications.queries";

const OPTIONS: { key: keyof FullNotificationPrefs; label: string; description: string }[] = [
  {
    key: "card_highlight",
    label: "Highlight the card",
    description: "Mark an agent's card while it waits for you.",
  },
  {
    key: "notify_on_attention",
    label: "Desktop notification",
    description: "Notify when an agent needs your input.",
  },
  {
    key: "tray_badge",
    label: "Tray badge",
    description: "Show on the tray icon how many agents are waiting.",
  },
  {
    key: "notify_on_finish",
    label: "Notify when finished",
    description: "Notify when an agent finishes its turn.",
  },
];

/** How noir gets your attention when an agent needs you. Every change is saved as it's made. */
export function NotificationsSection() {
  const prefs = useNotificationPrefs();
  const { mutate: save, error } = useSetNotificationPrefs();

  return (
    <Section
      title="Notifications"
      description="When an agent needs you. Detecting that needs noir's status hooks (see Hooks)."
    >
      {OPTIONS.map(({ key, label, description }) => (
        <SettingRow key={key} id={`notify-${key}`} label={label} description={description}>
          <Switch
            id={`notify-${key}`}
            checked={prefs[key]}
            onCheckedChange={(checked) => save({ ...prefs, [key]: checked })}
          />
        </SettingRow>
      ))}
      <InlineError error={error} prefix="Couldn't save" />
    </Section>
  );
}
