import { loadStoredValues } from "@/platform/storage";

// Safety net: surface otherwise-unhandled promise rejections / errors in the
// console instead of letting them vanish silently.
window.addEventListener("unhandledrejection", (e) => {
  console.error("[noir] unhandled rejection:", e.reason);
});
window.addEventListener("error", (e) => {
  console.error("[noir] uncaught error:", e.error ?? e.message);
});

// The stores read their saved values as soon as they load, so the app is only
// imported once those are back from ~/.noir/state.json (#33).
loadStoredValues()
  .then(() => import("./start"))
  .catch((e: unknown) => console.error("[noir] couldn't start:", e));
