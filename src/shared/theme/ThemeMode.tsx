import { createContext, useContext, type ReactNode } from "react";
import type { Theme } from "@/platform/ipc";
import { syntaxThemeFor } from "./syntaxTheme";

const ThemeModeContext = createContext<Theme>("gray");

/** Gives components below it the current theme (for what CSS can't theme, like code highlighting). */
export function ThemeModeProvider({ theme, children }: { theme: Theme; children: ReactNode }) {
  return <ThemeModeContext.Provider value={theme}>{children}</ThemeModeContext.Provider>;
}

export function useThemeMode(): Theme {
  return useContext(ThemeModeContext);
}

/** The code-highlighting style for the current theme. */
export function useSyntaxTheme() {
  return syntaxThemeFor(useThemeMode());
}
