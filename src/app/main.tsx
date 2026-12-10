import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import noirLogo from "@/assets/noir-logo.png";
import "@/assets/shimmer.css";
import "@/styles.css";
import { ErrorBoundary } from "@/shared/components/ErrorBoundary";
import { cachedAppearance } from "@/features/app-settings";
import { isFloatingWindow } from "@/platform/window";
import { applyTheme } from "@/shared/theme";
import { App } from "./App";
import { FloatingApp } from "./FloatingApp";
import { queryClient } from "./queryClient";

// Safety net: surface otherwise-unhandled promise rejections / errors in the
// console instead of letting them vanish silently.
window.addEventListener("unhandledrejection", (e) => {
  console.error("[noir] unhandled rejection:", e.reason);
});
window.addEventListener("error", (e) => {
  console.error("[noir] uncaught error:", e.error ?? e.message);
});

// The theme noir last used, before the first paint.
const appearance = cachedAppearance();
applyTheme(appearance.theme, appearance.customColors);

const icon =
  document.querySelector<HTMLLinkElement>('link[rel="icon"]') ??
  document.head.appendChild(document.createElement("link"));
icon.rel = "icon";
icon.type = "image/png";
icon.href = noirLogo;

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <ErrorBoundary>
        {/* The floating status widget runs this same bundle in its own window. */}
        {isFloatingWindow() ? <FloatingApp /> : <App />}
      </ErrorBoundary>
    </QueryClientProvider>
  </React.StrictMode>,
);
