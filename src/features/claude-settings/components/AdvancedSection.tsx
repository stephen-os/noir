import { useState } from "react";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Section } from "@/shared/components/Section";
import { keysPatch, type Settings } from "../model";
import { SaveSection } from "./SaveSection";

/** The API key helper, and settings.json as it is on disk now. */
export function AdvancedSection({ settings }: { settings: Settings }) {
  const loaded = typeof settings.apiKeyHelper === "string" ? settings.apiKeyHelper : "";
  const [helper, setHelper] = useState(loaded);
  const draft: Settings = helper.trim() ? { apiKeyHelper: helper.trim() } : {};
  return (
    <Section
      title="Advanced"
      actions={<SaveSection patch={keysPatch(settings, draft, ["apiKeyHelper"])} />}
    >
      <div className="space-y-2">
        <Label htmlFor="api-key-helper">API key helper</Label>
        <Input
          id="api-key-helper"
          placeholder="e.g. C:\tools\get-api-key.cmd"
          value={helper}
          onChange={(e) => setHelper(e.target.value)}
          className="font-mono text-sm"
        />
        <p className="text-xs text-muted-foreground">
          A script Claude Code runs to get the key for API requests.
        </p>
      </div>
      <div className="space-y-2">
        <Label>settings.json now</Label>
        <pre className="p-3 rounded-md bg-muted font-mono text-xs overflow-x-auto whitespace-pre-wrap">
          {JSON.stringify(settings, null, 2)}
        </pre>
        <p className="text-xs text-muted-foreground">
          The file as last read or saved. Each section saves only its own keys; everything else is
          kept as it is.
        </p>
      </div>
    </Section>
  );
}
