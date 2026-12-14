import { useState } from "react";
import { Plus } from "lucide-react";
import { Field } from "@/shared/components/Field";
import { InlineError } from "@/shared/components/InlineError";
import { KeyValueEditor, toRecord, type KeyValue } from "@/shared/components/KeyValueEditor";
import { SaveButton } from "@/shared/components/SaveButton";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { useAddServer } from "../mcp.queries";
import { SCOPE_LABELS, parseArgs, scopesFor, type Scope, type Transport } from "../model";

const TRANSPORTS: Record<Transport, string> = {
  stdio: "Command (stdio)",
  http: "URL (HTTP)",
  sse: "URL (SSE)",
};

/** Adds a server: one form, with a command or a URL depending on its transport. */
export function AddServerDialog({
  projectPath,
  onClose,
}: {
  projectPath: string | null;
  onClose: () => void;
}) {
  const scopes = scopesFor(projectPath);
  const [name, setName] = useState("");
  const [transport, setTransport] = useState<Transport>("stdio");
  const [command, setCommand] = useState("");
  const [args, setArgs] = useState("");
  const [url, setUrl] = useState("");
  const [env, setEnv] = useState<KeyValue[]>([]);
  const [scope, setScope] = useState<Scope>(scopes[0]);
  const add = useAddServer(projectPath);
  const stdio = transport === "stdio";

  const submit = () =>
    add.mutate(
      {
        name: name.trim(),
        transport,
        command: stdio ? command.trim() : null,
        args: stdio ? parseArgs(args) : [],
        env: stdio ? toRecord(env) : {},
        url: stdio ? null : url.trim(),
        scope,
      },
      { onSuccess: onClose },
    );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add an MCP server</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Name">
              <Input
                placeholder="e.g. github"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field label="Runs as">
              <Select value={transport} onValueChange={(t: Transport) => setTransport(t)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(TRANSPORTS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          {stdio ? (
            <>
              <Field label="Command">
                <Input
                  placeholder="e.g. npx"
                  value={command}
                  onChange={(e) => setCommand(e.target.value)}
                  className="font-mono"
                />
              </Field>
              <Field
                label="Arguments"
                hint="Separated by spaces; quote an argument that contains spaces."
              >
                <Input
                  placeholder={`e.g. -y @modelcontextprotocol/server-filesystem "C:\\My Files"`}
                  value={args}
                  onChange={(e) => setArgs(e.target.value)}
                  className="font-mono"
                />
              </Field>
              <Field label="Environment variables">
                <KeyValueEditor rows={env} onChange={setEnv} />
              </Field>
            </>
          ) : (
            <Field label="URL">
              <Input
                placeholder="https://example.com/mcp"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="font-mono"
              />
            </Field>
          )}

          <Field
            label="Scope"
            hint={!projectPath && "Select a workspace to add a server to one project."}
          >
            <Select value={scope} onValueChange={(s: Scope) => setScope(s)}>
              <SelectTrigger>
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
          </Field>

          <InlineError error={add.error} className="text-sm" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <SaveButton
            icon={Plus}
            onClick={submit}
            pending={add.isPending}
            disabled={!name.trim() || !(stdio ? command.trim() : url.trim())}
          >
            Add server
          </SaveButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
