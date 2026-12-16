import { useMutation } from "@tanstack/react-query";
import { findUpdate } from "@/platform/updater";
import { InlineError } from "@/shared/components/InlineError";
import { Section } from "@/shared/components/Section";
import { Button } from "@/shared/ui/button";
import { useAppVersion } from "../updates.queries";
import { installUpdate } from "../updates";

/** noir's version, and a check for a newer one, which you can install from here. */
export function UpdatesSection() {
  const version = useAppVersion();
  const check = useMutation({ mutationFn: findUpdate });
  const install = useMutation({ mutationFn: installUpdate });
  const update = check.data;

  return (
    <Section
      title="Updates"
      description="noir checks for a newer version each time it starts, and tells you with a notification."
      actions={
        <Button
          size="sm"
          variant="outline"
          disabled={check.isPending || install.isPending}
          onClick={() => check.mutate()}
        >
          {check.isPending ? "Checking…" : "Check for updates"}
        </Button>
      }
    >
      <p className="text-sm">
        You have noir {version ?? "…"}.{check.isSuccess && !update && " It's the latest version."}
      </p>
      {update && (
        <div className="flex items-center gap-3">
          <p className="flex-1 text-sm">
            noir {update.version} is available. Installing it restarts noir, which closes running
            agents.
          </p>
          <Button size="sm" disabled={install.isPending} onClick={() => install.mutate(update)}>
            {install.isPending ? "Installing…" : "Install and restart"}
          </Button>
        </div>
      )}
      <InlineError error={check.error} prefix="Couldn't check for updates" />
      <InlineError error={install.error} prefix="Couldn't install the update" />
    </Section>
  );
}
