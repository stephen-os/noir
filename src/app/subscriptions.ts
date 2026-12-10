import { focusAgent } from "@/features/agents";
import { events, subscribe } from "@/platform/events";
import { go } from "@/shared/navigation";

/** Starts the main window's app-wide backend subscriptions; returns the function that stops them. */
export function startSubscriptions(): () => void {
  // The tray's "Go to a waiting agent".
  return subscribe(events.trayFocusNeedsYou, (agentId) => {
    go("code");
    focusAgent({ agentId });
  });
}
