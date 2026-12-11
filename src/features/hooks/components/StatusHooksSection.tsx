import { Section } from "@/shared/components/Section";
import { SettingRow } from "@/shared/components/SettingRow";
import { Switch } from "@/shared/ui/switch";
import { useSetStatusHooks, useStatusHooksInstalled } from "../statusHooks.queries";

/** The switch for noir's own status hooks, which tell it when an agent needs you or finishes. */
export function StatusHooksSection() {
  const installed = useStatusHooksInstalled();
  const { mutate: setInstalled, isPending, error } = useSetStatusHooks();

  return (
    <Section
      title="noir's status hooks"
      description="Notification, Stop, SubagentStop and UserPromptSubmit hooks that tell noir when an agent needs you or finishes. Your own hooks are never touched."
    >
      <SettingRow
        id="status-hooks"
        label="Live needs-you detection"
        description="Drives the card highlight, the Dashboard, notifications and the tray badge."
      >
        <Switch
          id="status-hooks"
          checked={installed.data ?? false}
          disabled={installed.isPending || isPending}
          onCheckedChange={setInstalled}
        />
      </SettingRow>
      {installed.isError && (
        <p className="text-xs text-destructive">
          Couldn't check the hooks: {installed.error.message}
        </p>
      )}
      {error && <p className="text-xs text-destructive">Couldn't change them: {error.message}</p>}
    </Section>
  );
}
