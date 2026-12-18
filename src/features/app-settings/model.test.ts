import { describe, expect, it } from "vitest";
import { DEFAULT_CUSTOM_COLORS } from "@/shared/theme";
import {
  DEFAULT_APPEARANCE,
  DEFAULT_NOTIFICATIONS,
  notificationsWithDefaults,
  terminalTextWithDefaults,
  withDefaults,
} from "./model";

describe("terminalTextWithDefaults", () => {
  it("keeps what is set and fills the rest", () => {
    expect(terminalTextWithDefaults({ size: 16, spacing: "compact" })).toEqual({
      font: "",
      size: 16,
      spacing: "compact",
      weight: "regular",
    });
  });
});

describe("withDefaults", () => {
  it("gives the defaults for an empty appearance", () => {
    expect(withDefaults({})).toEqual(DEFAULT_APPEARANCE);
  });

  it("keeps what is set and fills the remaining custom colours", () => {
    const full = withDefaults({
      theme: "custom",
      customColors: { background: "oklch(0.2 0 0)" },
      startupIntro: false,
    });
    expect(full.theme).toBe("custom");
    expect(full.startupIntro).toBe(false);
    expect(full.customColors.background).toBe("oklch(0.2 0 0)");
    expect(full.customColors.foreground).toBe(DEFAULT_CUSTOM_COLORS.foreground);
  });
});

describe("notificationsWithDefaults", () => {
  it("keeps what is set and fills the rest", () => {
    expect(notificationsWithDefaults({ tray_badge: false })).toEqual({
      ...DEFAULT_NOTIFICATIONS,
      tray_badge: false,
    });
  });
});
