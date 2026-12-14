import { useRef, useState, type ChangeEvent } from "react";
import { Download, FileText, Loader2 } from "lucide-react";
import { InlineError } from "@/shared/components/InlineError";
import { Section } from "@/shared/components/Section";
import { Button } from "@/shared/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { useImportDesktop, useImportJson } from "../mcp.queries";
import { SCOPE_LABELS, scopesFor, serversFromJson, type ImportOutcome, type Scope } from "../model";

/** Imports servers from Claude Desktop or a JSON file, into the scope you pick. */
export function ImportServers({ projectPath }: { projectPath: string | null }) {
  const scopes = scopesFor(projectPath);
  const [picked, setScope] = useState<Scope>("user");
  const scope = scopes.includes(picked) ? picked : "user";
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const desktop = useImportDesktop(projectPath);
  const json = useImportJson(projectPath);
  const busy = desktop.isPending || json.isPending;

  const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    desktop.reset();
    setFileError(null);
    try {
      json.mutate({ servers: serversFromJson(await file.text(), file.name), scope });
    } catch (err) {
      setFileError(err instanceof Error ? err.message : String(err));
    }
  };

  const outcome = desktop.data ?? json.data;
  const error = fileError ?? desktop.error?.message ?? json.error?.message;

  return (
    <Section title="Import" description="Add servers you already have elsewhere.">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={scope} onValueChange={(s: Scope) => setScope(s)}>
          <SelectTrigger className="w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {scopes.map((s) => (
              <SelectItem key={s} value={s}>
                {SCOPE_LABELS[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="sm"
          className="gap-2"
          disabled={busy}
          onClick={() => {
            json.reset();
            setFileError(null);
            desktop.mutate(scope);
          }}
        >
          {desktop.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
          From Claude Desktop
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="gap-2"
          disabled={busy}
          onClick={() => fileInput.current?.click()}
        >
          {json.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <FileText className="h-4 w-4" />
          )}
          From a JSON file
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".json"
          className="hidden"
          onChange={importFile}
        />
      </div>
      <InlineError error={error} className="text-sm" />
      {outcome && <ImportSummary outcomes={outcome} />}
    </Section>
  );
}

function ImportSummary({ outcomes }: { outcomes: ImportOutcome[] }) {
  const added = outcomes.filter((o) => o.success).map((o) => o.name);
  const failed = outcomes.filter((o) => !o.success);
  if (outcomes.length === 0)
    return <p className="text-sm text-muted-foreground">No servers found.</p>;
  return (
    <div className="space-y-1 text-sm">
      {added.length > 0 && <p className="text-success">Added {added.join(", ")}.</p>}
      {failed.map((o) => (
        <p key={o.name} className="text-destructive">
          {o.name}: {o.error ?? "failed"}
        </p>
      ))}
    </div>
  );
}
