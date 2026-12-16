import { useEffect, useState } from "react";
import { setAgentNames } from "@/features/agents";
import {
  migrateLegacyNotificationPrefs,
  useAgentNames,
  useAppearance,
  useApplyAppearance,
} from "@/features/app-settings";
import { ReleaseNotesDialog, announceUpdate } from "@/features/updates";
import { isFindKey } from "@/shared/lib/keys";
import { logError } from "@/shared/lib/logError";
import { ThemeModeProvider } from "@/shared/theme";
import { queryClient } from "./queryClient";
import { Shell } from "./shell/Shell";
import { StartupIntro } from "./shell/StartupIntro";
import { startSubscriptions } from "./subscriptions";

const INTRO_MS = 2000;

/** The main window: the shell, with the startup intro over it for its first moments. */
export function App() {
  useApplyAppearance();
  useEffect(() => startSubscriptions("main"), []);
  useEffect(() => {
    migrateLegacyNotificationPrefs(queryClient).catch(logError("migrate notification prefs"));
  }, []);
  useEffect(() => {
    announceUpdate().catch(logError("check for update"));
  }, []);
  // Ctrl+F is noir's: Threads opens its search, and elsewhere it does nothing, so
  // WebView2's own find bar never opens. A focused terminal takes the key first.
  useEffect(() => {
    const swallowFind = (e: KeyboardEvent) => {
      if (isFindKey(e)) e.preventDefault();
    };
    window.addEventListener("keydown", swallowFind);
    return () => window.removeEventListener("keydown", swallowFind);
  }, []);

  // New agent cards take their names from Preferences.
  const agentNames = useAgentNames();
  useEffect(() => setAgentNames(agentNames), [agentNames]);

  const { startupIntro, theme } = useAppearance();
  const [introOver, setIntroOver] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setIntroOver(true), INTRO_MS);
    return () => window.clearTimeout(timer);
  }, []);

  const introShowing = startupIntro && !introOver;
  return (
    <ThemeModeProvider theme={theme}>
      <Shell />
      <StartupIntro visible={introShowing} />
      {!introShowing && <ReleaseNotesDialog />}
    </ThemeModeProvider>
  );
}
