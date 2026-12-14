import { useState } from "react";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Section } from "@/shared/components/Section";
import { useSyntaxTheme } from "@/shared/theme";
import { keysPatch, type Settings } from "../model";
import { SaveSection } from "./SaveSection";

/** The API key helper, and settings.json as it is on disk now. */
export function AdvancedSection({ settings }: { settings: Settings }) {
  const loaded = typeof settings.apiKeyHelper === "string" ? settings.apiKeyHelper : "";
  const [helper, setHelper] = useState(loaded);
  const syntaxTheme = useSyntaxTheme();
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
        <div className="rounded-md bg-muted overflow-x-auto">
          <SyntaxHighlighter
            language="json"
            style={syntaxTheme}
            customStyle={{ margin: 0, padding: "0.75rem", fontSize: "0.75rem" }}
          >
            {JSON.stringify(settings, null, 2)}
          </SyntaxHighlighter>
        </div>
        <p className="text-xs text-muted-foreground">
          The file as last read or saved. Each section saves only its own keys; everything else is
          kept as it is.
        </p>
      </div>
    </Section>
  );
}
