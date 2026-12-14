import { focusAgent, startAgentSubscriptions } from "@/features/agents";
import { receiveAppearance } from "@/features/app-settings";
import { receiveStatuses } from "@/features/status";
import { events, subscribe } from "@/platform/events";
import { go } from "@/shared/navigation";
import { queryClient } from "./queryClient";

/** Starts this window's app-wide backend subscriptions; returns the function that stops them. */
export function startSubscriptions(window: "main" | "floating"): () => void {
  const stops = [
    subscribe(events.prefsAppearance, (appearance) => receiveAppearance(queryClient, appearance)),
    subscribe(events.statusUpdate, (statuses) => receiveStatuses(queryClient, statuses)),
  ];
  if (window === "main") {
    stops.push(startAgentSubscriptions());
    // The tray's "Go to a waiting agent".
    stops.push(
      subscribe(events.trayFocusNeedsYou, (agentId) => {
        go("code");
        focusAgent({ agentId });
      }),
    );
  }
  return () => stops.forEach((stop) => stop());
}
