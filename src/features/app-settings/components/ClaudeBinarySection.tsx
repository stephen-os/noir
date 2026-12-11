import { ClaudeVersionSelector } from "@/components/ClaudeVersionSelector";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingState } from "@/shared/components/LoadingState";
import { Section } from "@/shared/components/Section";
import { useClaudeBinaryPath, useSetClaudeBinaryPath } from "../connection.queries";

/** Which Claude Code executable saved agents and MCP use. Saved when you pick one. */
export function ClaudeBinarySection() {
  const current = useClaudeBinaryPath();
  const { mutate: save, error } = useSetClaudeBinaryPath();

  return (
    <Section
      title="Claude Code executable"
      description="Used by saved agents and the MCP view. Agent cards run claude from your PATH."
    >
      {current.isPending ? (
        <LoadingState />
      ) : current.isError ? (
        <ErrorState title="Couldn't read the setting" error={current.error} />
      ) : (
        <ClaudeVersionSelector
          selectedPath={current.data}
          onSelect={(installation) => {
            if (installation.path !== current.data) save(installation.path);
          }}
          simplified
        />
      )}
      {error && <p className="text-xs text-destructive">Couldn't save: {error.message}</p>}
    </Section>
  );
}
