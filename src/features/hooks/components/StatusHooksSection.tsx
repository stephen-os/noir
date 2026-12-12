import { Section } from "@/shared/components/Section";
import { Button } from "@/shared/ui/button";
import { useSetStatusHooks, useStatusHooksInstalled } from "../statusHooks.queries";

/**
 * Installs or uninstalls noir's own status hooks, which tell it when an agent
 * needs you or has finished its turn.
 */
export function StatusHooksSection() {
  const installed = useStatusHooksInstalled();
  const { mutate: setInstalled, isPending, error } = useSetStatusHooks();
  const isInstalled = installed.data === true;

  const label = isPending
    ? isInstalled
      ? "Uninstalling…"
      : "Installing…"
    : isInstalled
      ? "Uninstall"
      : "Install";

  return (
    <Section
      title="noir's status hooks"
      description="Tell noir when an agent needs you or finishes its turn: the card outline, the Dashboard, notifications and the tray badge."
      actions={
        <Button
          size="sm"
          variant={isInstalled ? "outline" : "default"}
          disabled={installed.isPending || isPending}
          onClick={() => setInstalled(!isInstalled)}
        >
          {label}
        </Button>
      }
    >
      <p className="text-sm">
        {installed.isPending ? (
          <span className="text-muted-foreground">Checking…</span>
        ) : isInstalled ? (
          <span className="text-success">Installed</span>
        ) : (
          <span className="text-muted-foreground">Not installed</span>
        )}
      </p>
      <p className="text-xs text-muted-foreground">
        Installing adds noir&apos;s hook to five events in ~/.claude/settings.json
        (UserPromptSubmit, PermissionRequest, PreToolUse for the question tool only, Notification
        and Stop) and a helper script, ~/.noir/hooks/noir-hook.ps1. Uninstalling removes both. Your
        own hooks are never touched, and running agents pick up the change.
      </p>
      {installed.isError && (
        <p className="text-xs text-destructive">
          Couldn&apos;t check the hooks: {installed.error.message}
        </p>
      )}
      {error && (
        <p className="text-xs text-destructive">Couldn&apos;t change them: {error.message}</p>
      )}
    </Section>
  );
}
