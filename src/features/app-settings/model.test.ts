import { describe, expect, it } from "vitest";
import { DEFAULT_CUSTOM_COLORS } from "@/shared/theme";
import { DEFAULT_APPEARANCE, withDefaults } from "./model";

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
