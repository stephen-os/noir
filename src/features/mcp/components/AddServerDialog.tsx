import { useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { InlineError } from "@/shared/components/InlineError";
import { KeyValueEditor, toRecord, type KeyValue } from "@/shared/components/KeyValueEditor";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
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
            <div className="space-y-2">
              <Label>Name</Label>
              <Input
                placeholder="e.g. github"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Runs as</Label>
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
            </div>
          </div>

          {stdio ? (
            <>
              <div className="space-y-2">
                <Label>Command</Label>
                <Input
                  placeholder="e.g. npx"
                  value={command}
                  onChange={(e) => setCommand(e.target.value)}
                  className="font-mono"
                />
              </div>
              <div className="space-y-2">
                <Label>Arguments</Label>
                <Input
                  placeholder={`e.g. -y @modelcontextprotocol/server-filesystem "C:\\My Files"`}
                  value={args}
                  onChange={(e) => setArgs(e.target.value)}
                  className="font-mono"
                />
                <p className="text-xs text-muted-foreground">
                  Separated by spaces; quote an argument that contains spaces.
                </p>
              </div>
              <div className="space-y-2">
                <Label>Environment variables</Label>
                <KeyValueEditor rows={env} onChange={setEnv} />
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <Label>URL</Label>
              <Input
                placeholder="https://example.com/mcp"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="font-mono"
              />
            </div>
          )}

          <div className="space-y-2">
            <Label>Scope</Label>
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
            {!projectPath && (
              <p className="text-xs text-muted-foreground">
                Select a workspace to add a server to one project.
              </p>
            )}
          </div>

          <InlineError error={add.error} className="text-sm" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            disabled={!name.trim() || !(stdio ? command.trim() : url.trim()) || add.isPending}
          >
            {add.isPending ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Plus className="h-4 w-4 mr-2" />
            )}
            Add server
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
