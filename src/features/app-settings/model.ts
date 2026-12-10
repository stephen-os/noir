import type { Appearance, Theme } from "@/platform/ipc";
import { DEFAULT_CUSTOM_COLORS, type CustomColors } from "@/shared/theme";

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
