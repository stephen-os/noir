import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { FloatingWidget } from "./components/FloatingWidget";
import { isFloatingWindow } from "./platform/window";
import { ThemeProvider } from "./contexts/ThemeContext";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "./assets/shimmer.css";
import "./styles.css";
import AppIcon from "./assets/noir-logo.png";

// Safety net: surface otherwise-unhandled promise rejections / errors in the
// console instead of letting them vanish silently.
window.addEventListener("unhandledrejection", (e) => {
  console.error("[noir] unhandled rejection:", e.reason);
});
window.addEventListener("error", (e) => {
  console.error("[noir] uncaught error:", e.error ?? e.message);
});

// Set favicon to the new app icon (avoids needing /public)
(() => {
  try {
    const existing = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const link = existing ?? document.createElement("link");
    link.rel = "icon";
    link.type = "image/png";
    link.href = AppIcon;
    if (!existing) {
      document.head.appendChild(link);
    }
  } catch (_) {
    // Non-fatal if document/head is not available
  }
})();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {/* The floating status widget reuses this bundle in its own window. */}
    {isFloatingWindow() ? (
      <ErrorBoundary>
        <ThemeProvider>
          <FloatingWidget />
        </ThemeProvider>
      </ErrorBoundary>
    ) : (
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    )}
  </React.StrictMode>,
);
