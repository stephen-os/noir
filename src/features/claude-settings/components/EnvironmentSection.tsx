import { useState } from "react";
import { KeyValueEditor } from "@/shared/components/KeyValueEditor";
import { Section } from "@/shared/components/Section";
import { envPatch, envRows, type Settings } from "../model";
import { SaveSection } from "./SaveSection";

/** Environment variables set for every Claude Code session. */
export function EnvironmentSection({ settings }: { settings: Settings }) {
  const [rows, setRows] = useState(() => envRows(settings));
  return (
    <Section
      title="Environment"
      description={
        <>
          Set for every Claude Code session, e.g. <code>ANTHROPIC_MODEL</code> or{" "}
          <code>DISABLE_COST_WARNINGS=1</code>.
        </>
      }
      actions={<SaveSection patch={envPatch(settings, rows)} />}
    >
      <KeyValueEditor rows={rows} onChange={setRows} />
    </Section>
  );
}
