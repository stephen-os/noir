import { useEffect } from "react";
import { FloatingWidget } from "@/components/FloatingWidget";
import { useApplyAppearance } from "@/features/app-settings";
import { startSubscriptions } from "./subscriptions";

/** The always-on-top status widget's window. */
export function FloatingApp() {
  useApplyAppearance();
  useEffect(() => startSubscriptions("floating"), []);
  return <FloatingWidget />;
}
