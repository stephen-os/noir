import { useState } from "react";
import { Section } from "@/shared/components/Section";
import { permissionsPatch, rulesOf, type RuleKind, type Settings } from "../model";
import { RuleList } from "./RuleList";
import { SaveSection } from "./SaveSection";

const LISTS: Record<RuleKind, { label: string; description: string; placeholder: string }> = {
  allow: {
    label: "Allow",
    description: "Runs without asking.",
    placeholder: "e.g. Bash(npm run test:*)",
  },
  ask: {
    label: "Ask",
    description: "Always asks, even in accept-edits and bypass modes.",
    placeholder: "e.g. Bash(git push:*)",
  },
  deny: {
    label: "Deny",
    description: "Never runs.",
    placeholder: "e.g. Bash(curl:*)",
  },
};

/** The allow, ask and deny rules. Other permission settings (default mode, extra folders) are kept. */
export function PermissionsSection({ settings }: { settings: Settings }) {
  const [lists, setLists] = useState<Record<RuleKind, string[]>>(() => ({
    allow: rulesOf(settings, "allow"),
    ask: rulesOf(settings, "ask"),
    deny: rulesOf(settings, "deny"),
  }));
  return (
    <Section
      title="Permissions"
      description={
        <>
          Which tools Claude Code may use without asking. Rules look like <code>Bash</code>,{" "}
          <code>Bash(npm run test:*)</code>, <code>Read(~/.zshrc)</code> or{" "}
          <code>Edit(docs/**)</code>; deny is checked first, then ask, then allow.
        </>
      }
      actions={<SaveSection patch={permissionsPatch(settings, lists)} />}
    >
      {(Object.keys(LISTS) as RuleKind[]).map((kind) => (
        <RuleList
          key={kind}
          {...LISTS[kind]}
          rules={lists[kind]}
          onChange={(rules) => setLists((l) => ({ ...l, [kind]: rules }))}
        />
      ))}
    </Section>
  );
}
