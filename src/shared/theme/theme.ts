import type { Theme } from "@/platform/ipc";

/** The custom theme's colours when none are set (the dark theme's). */
export const DEFAULT_CUSTOM_COLORS = {
  background: "oklch(0.12 0.01 240)",
  foreground: "oklch(0.98 0.01 240)",
  card: "oklch(0.14 0.01 240)",
  cardForeground: "oklch(0.98 0.01 240)",
  primary: "oklch(0.98 0.01 240)",
  primaryForeground: "oklch(0.12 0.01 240)",
  secondary: "oklch(0.16 0.01 240)",
  secondaryForeground: "oklch(0.98 0.01 240)",
  muted: "oklch(0.16 0.01 240)",
  mutedForeground: "oklch(0.65 0.01 240)",
  accent: "oklch(0.16 0.01 240)",
  accentForeground: "oklch(0.98 0.01 240)",
  destructive: "oklch(0.6 0.2 25)",
  destructiveForeground: "oklch(0.98 0.01 240)",
  border: "oklch(0.16 0.01 240)",
  input: "oklch(0.16 0.01 240)",
  ring: "oklch(0.98 0.01 240)",
};

export type CustomColors = typeof DEFAULT_CUSTOM_COLORS;

const THEMES: Theme[] = ["dark", "gray", "light", "custom"];

/** `cardForeground` → `--color-card-foreground` */
const cssVariable = (token: string) => `--color-${token.replace(/([A-Z])/g, "-$1").toLowerCase()}`;

/**
 * Applies a theme to the document: its `theme-*` class on `<html>`, and for
 * the custom theme, its colours as CSS variables (removed for the others).
 */
export function applyTheme(theme: Theme, customColors: CustomColors) {
  const root = document.documentElement;
  root.classList.remove(...THEMES.map((t) => `theme-${t}`));
  root.classList.add(`theme-${theme}`);
  for (const [token, value] of Object.entries(customColors)) {
    if (theme === "custom") root.style.setProperty(cssVariable(token), value);
    else root.style.removeProperty(cssVariable(token));
  }
}
