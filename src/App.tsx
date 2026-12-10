import { useState, useEffect } from "react";
import { api } from "@/lib/api";
import { OutputCacheProvider } from "@/lib/outputCache";
import { TabProvider } from "@/contexts/TabContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { getPrefs, pushPrefs } from "@/lib/noirPrefs";
import { Shell } from "@/app/shell/Shell";
import { startSubscriptions } from "@/app/subscriptions";
import { StartupIntro } from "@/components/StartupIntro";

/**
 * Main App component - wraps noir's shell with the app-wide providers and the
 * one-time startup intro.
 */
function App() {
  const [showIntro, setShowIntro] = useState(() => {
    // Read cached preference synchronously to avoid any initial flash
    try {
      const cached =
        typeof window !== "undefined"
          ? window.localStorage.getItem("app_setting:startup_intro_enabled")
          : null;
      if (cached === "true") return true;
      if (cached === "false") return false;
    } catch (_ignore) {}
    return true; // default if no cache
  });

  useEffect(() => startSubscriptions(), []);
  // The backend acts on the notification prefs; the Dashboard still keeps them in
  // localStorage until it reads them from the backend (Phase 3).
  useEffect(() => pushPrefs(getPrefs()), []);

  useEffect(() => {
    let timer: number | undefined;
    (async () => {
      try {
        const pref = await api.getSetting("startup_intro_enabled");
        const enabled = pref === null ? true : pref === "true";
        if (enabled) {
          // keep intro visible and hide after duration
          timer = window.setTimeout(() => setShowIntro(false), 2000);
        } else {
          // user disabled intro: hide immediately to avoid any overlay delay
          setShowIntro(false);
        }
      } catch (err) {
        // On failure, show intro once to keep UX consistent
        timer = window.setTimeout(() => setShowIntro(false), 2000);
      }
    })();
    return () => {
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  return (
    <ThemeProvider>
      <OutputCacheProvider>
        <TabProvider>
          <Shell />
          <StartupIntro visible={showIntro} />
        </TabProvider>
      </OutputCacheProvider>
    </ThemeProvider>
  );
}

export default App;
