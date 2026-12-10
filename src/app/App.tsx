import { useEffect, useState } from "react";
import { useAppearance, useApplyAppearance } from "@/features/app-settings";
import { getPrefs, pushPrefs } from "@/lib/noirPrefs";
import { Shell } from "./shell/Shell";
import { StartupIntro } from "./shell/StartupIntro";
import { startSubscriptions } from "./subscriptions";

const INTRO_MS = 2000;

/** The main window: the shell, with the startup intro over it for its first moments. */
export function App() {
  useApplyAppearance();
  useEffect(() => startSubscriptions("main"), []);
  // The backend acts on the notification prefs; the Dashboard still keeps them in
  // localStorage until it reads them from the backend (Phase 3).
  useEffect(() => pushPrefs(getPrefs()), []);

  const { startupIntro } = useAppearance();
  const [introOver, setIntroOver] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setIntroOver(true), INTRO_MS);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <>
      <Shell />
      <StartupIntro visible={startupIntro && !introOver} />
    </>
  );
}
