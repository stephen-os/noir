import { useState } from "react";
import { Input } from "@/shared/ui/input";
import { Switch } from "@/shared/ui/switch";
import { Section } from "@/shared/components/Section";
import { SettingRow } from "@/shared/components/SettingRow";
import { keysPatch, type Settings } from "../model";
import { SaveSection } from "./SaveSection";

export const GENERAL_KEYS = ["verbose", "cleanupPeriodDays"];

/** Claude Code's general options. */
export function GeneralSection({ settings }: { settings: Settings }) {
  const [verbose, setVerbose] = useState(settings.verbose === true);
  const [days, setDays] = useState(
    typeof settings.cleanupPeriodDays === "number" ? String(settings.cleanupPeriodDays) : "",
  );
  const draft: Settings = {
    // Left out while off and never set, so opening the view doesn't add `verbose: false`.
    ...(verbose || settings.verbose !== undefined ? { verbose } : {}),
    ...(days.trim() ? { cleanupPeriodDays: Number(days) } : {}),
  };
  const daysValid = !days.trim() || (Number.isInteger(Number(days)) && Number(days) >= 1);
  return (
    <Section
      title="General"
      actions={<SaveSection patch={daysValid ? keysPatch(settings, draft, GENERAL_KEYS) : {}} />}
    >
      <SettingRow
        id="verbose"
        label="Verbose output"
        description="Show tools' full input and output instead of summaries."
      >
        <Switch id="verbose" checked={verbose} onCheckedChange={setVerbose} />
      </SettingRow>
      <SettingRow
        id="cleanup"
        label="Keep transcripts for (days)"
        description={
          daysValid
            ? "Older chat transcripts are deleted. Empty uses Claude Code's default (30)."
            : "Enter a whole number of days, 1 or more."
        }
      >
        <Input
          id="cleanup"
          type="number"
          min={1}
          placeholder="30"
          value={days}
          onChange={(e) => setDays(e.target.value)}
          className="w-24"
        />
      </SettingRow>
    </Section>
  );
}
