import { Check } from "lucide-react";
import type { Theme } from "@/platform/ipc";
import { InlineError } from "@/shared/components/InlineError";
import { Section } from "@/shared/components/Section";
import { SettingRow } from "@/shared/components/SettingRow";
import { cn } from "@/shared/lib/utils";
import { DEFAULT_CUSTOM_COLORS, type CustomColors } from "@/shared/theme";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Switch } from "@/shared/ui/switch";
import { useAppearance, useSetAppearance } from "../appearance.queries";

const THEMES: { id: Theme; label: string }[] = [
  { id: "dark", label: "Dark" },
  { id: "gray", label: "Gray" },
  { id: "light", label: "Light" },
  { id: "custom", label: "Custom" },
];

/** The custom-theme colours offered for editing; the rest follow from the defaults. */
const EDITABLE_COLORS: { token: keyof CustomColors; label: string }[] = [
  { token: "background", label: "Background" },
  { token: "foreground", label: "Foreground" },
  { token: "primary", label: "Primary" },
  { token: "card", label: "Card" },
  { token: "accent", label: "Accent" },
  { token: "destructive", label: "Destructive" },
];

/** The theme, custom colours and startup intro. Every change is saved as it's made. */
export function AppearanceSection() {
  const appearance = useAppearance();
  const { mutate: save, error } = useSetAppearance();
  const setColor = (token: keyof CustomColors, value: string) =>
    save({ ...appearance, customColors: { ...appearance.customColors, [token]: value } });

  return (
    <Section title="Appearance" description="Saved as you change it. Agent terminals stay dark.">
      <SettingRow label="Theme">
        <div className="flex items-center gap-1 p-1 bg-muted/30 rounded-lg">
          {THEMES.map(({ id, label }) => (
            <button
              key={id}
              onClick={() => save({ ...appearance, theme: id })}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors",
                appearance.theme === id ? "bg-background shadow-sm" : "hover:bg-background/50",
              )}
            >
              {appearance.theme === id && <Check className="h-3 w-3" />}
              {label}
            </button>
          ))}
        </div>
      </SettingRow>

      {appearance.theme === "custom" && (
        <div className="space-y-3 p-3 border border-border/60 rounded-md bg-muted/20">
          <div className="grid grid-cols-2 gap-3">
            {EDITABLE_COLORS.map(({ token, label }) => (
              <div key={token} className="space-y-1.5">
                <Label htmlFor={`color-${token}`} className="text-xs">
                  {label}
                </Label>
                <div className="flex gap-2">
                  <Input
                    id={`color-${token}`}
                    value={appearance.customColors[token]}
                    onChange={(e) => setColor(token, e.target.value)}
                    placeholder={DEFAULT_CUSTOM_COLORS[token]}
                    className="font-mono text-xs"
                  />
                  <div
                    className="w-9 h-9 shrink-0 rounded border border-border"
                    style={{ backgroundColor: appearance.customColors[token] }}
                  />
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Any CSS colour: hex, rgb, oklch, …</p>
        </div>
      )}

      <SettingRow
        id="startup-intro"
        label="Startup intro"
        description="Show the logo animation when noir starts."
      >
        <Switch
          id="startup-intro"
          checked={appearance.startupIntro}
          onCheckedChange={(checked) => save({ ...appearance, startupIntro: checked })}
        />
      </SettingRow>

      <InlineError error={error} prefix="Couldn't save" />
    </Section>
  );
}
