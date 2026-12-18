import type { Appearance, NotificationPrefs, TerminalText, Theme } from "@/platform/ipc";
import { DEFAULT_CUSTOM_COLORS, type CustomColors } from "@/shared/theme";
import { DEFAULT_TERMINAL_TEXT, type FullTerminalText } from "@/shared/theme/terminalTheme";

/** The appearance with every field filled in. */
export interface FullAppearance {
  theme: Theme;
  customColors: CustomColors;
  startupIntro: boolean;
}

export const DEFAULT_APPEARANCE: FullAppearance = {
  theme: "gray",
  customColors: DEFAULT_CUSTOM_COLORS,
  startupIntro: true,
};

/** Fills in what the backend left out; custom colours it doesn't have take the defaults. */
export function withDefaults(appearance: Appearance): FullAppearance {
  return {
    theme: appearance.theme ?? DEFAULT_APPEARANCE.theme,
    customColors: { ...DEFAULT_CUSTOM_COLORS, ...appearance.customColors },
    startupIntro: appearance.startupIntro ?? DEFAULT_APPEARANCE.startupIntro,
  };
}

/** The notification settings with every field filled in. */
export type FullNotificationPrefs = Required<NotificationPrefs>;

export const DEFAULT_NOTIFICATIONS: FullNotificationPrefs = {
  notify_on_attention: true,
  tray_badge: true,
  card_highlight: true,
  notify_on_finish: false,
};

/** Fills in the notification settings the backend left out. */
export function notificationsWithDefaults(prefs: NotificationPrefs): FullNotificationPrefs {
  return { ...DEFAULT_NOTIFICATIONS, ...prefs };
}

/** Fills in the terminal text settings the backend left out. */
export function terminalTextWithDefaults(text: TerminalText): FullTerminalText {
  return { ...DEFAULT_TERMINAL_TEXT, ...text };
}
