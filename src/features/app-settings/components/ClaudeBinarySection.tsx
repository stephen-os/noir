import { ErrorState } from "@/shared/components/ErrorState";
import { InlineError } from "@/shared/components/InlineError";
import { LoadingState } from "@/shared/components/LoadingState";
import { Section } from "@/shared/components/Section";
import { Badge } from "@/shared/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import {
  useClaudeBinaryPath,
  useClaudeInstallations,
  useSetClaudeBinaryPath,
} from "../connection.queries";

/**
 * Which Claude Code executable saved agents and MCP use. Saved when you pick one;
 * until then the first one found is used, without being saved.
 */
export function ClaudeBinarySection() {
  const current = useClaudeBinaryPath();
  const installations = useClaudeInstallations();
  const { mutate: save, error } = useSetClaudeBinaryPath();
  const found = installations.data ?? [];

  return (
    <Section
      title="Claude Code executable"
      description="Used by saved agents and the MCP view. Agent cards run claude from your PATH."
    >
      {current.isPending || installations.isPending ? (
        <LoadingState />
      ) : current.isError || installations.isError ? (
        <ErrorState
          title="Couldn't find Claude Code"
          error={current.error ?? installations.error}
          onRetry={() => {
            void current.refetch();
            void installations.refetch();
          }}
        />
      ) : (
        <Select
          value={current.data ?? ""}
          onValueChange={(path) => path !== current.data && save(path)}
        >
          <SelectTrigger>
            <SelectValue
              placeholder={
                found[0] ? `Found automatically: ${found[0].path}` : "No Claude Code found"
              }
            />
          </SelectTrigger>
          <SelectContent>
            {found.map((i) => (
              <SelectItem key={i.path} value={i.path}>
                <span className="font-mono text-sm">{i.path}</span>
                <span className="text-xs text-muted-foreground ml-2">
                  {i.version ?? "unknown version"} · {i.source}
                </span>
                <Badge variant="outline" className="ml-2 text-xs">
                  {i.installation_type}
                </Badge>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      <InlineError error={error} prefix="Couldn't save" />
    </Section>
  );
}
