import { useEffect } from "react";
import { useApplyAppearance } from "@/features/app-settings";
import { StatusWidget } from "@/features/status";
import { startSubscriptions } from "./subscriptions";

/** The always-on-top status widget's window. */
export function FloatingApp() {
  useApplyAppearance();
  useEffect(() => startSubscriptions("floating"), []);
  return <StatusWidget />;
}
