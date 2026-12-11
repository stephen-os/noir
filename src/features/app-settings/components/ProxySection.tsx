import { useState } from "react";
import type { ProxySettings } from "@/platform/ipc";
import { Section } from "@/shared/components/Section";
import { SettingRow } from "@/shared/components/SettingRow";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Switch } from "@/shared/ui/switch";
import { useProxySettings, useSaveProxySettings } from "../connection.queries";

type ProxyUrl = "http_proxy" | "https_proxy" | "no_proxy" | "all_proxy";

const FIELDS: { key: ProxyUrl; label: string; placeholder: string; hint?: string }[] = [
  { key: "http_proxy", label: "HTTP proxy", placeholder: "http://proxy.example.com:8080" },
  { key: "https_proxy", label: "HTTPS proxy", placeholder: "http://proxy.example.com:8080" },
  {
    key: "no_proxy",
    label: "No proxy",
    placeholder: "localhost,127.0.0.1,.example.com",
    hint: "Comma-separated hosts that bypass the proxy.",
  },
  {
    key: "all_proxy",
    label: "All protocols (optional)",
    placeholder: "socks5://proxy.example.com:1080",
    hint: "Used for any protocol without its own proxy above.",
  },
];

/** The proxy for noir and everything it starts, including Claude Code. Saved with its Save button. */
export function ProxySection() {
  const saved = useProxySettings();
  const save = useSaveProxySettings();
  const [draft, setDraft] = useState<ProxySettings | null>(null);
  const shown: ProxySettings = draft ?? saved.data ?? {};
  const changed = draft !== null && JSON.stringify(draft) !== JSON.stringify(saved.data);
  const edit = (change: ProxySettings) => setDraft({ ...shown, ...change });

  return (
    <Section
      title="Proxy"
      description="Applied to noir and every process it starts, including Claude Code."
      actions={
        <Button
          size="sm"
          disabled={!changed || save.isPending}
          onClick={() => save.mutate(shown, { onSuccess: () => setDraft(null) })}
        >
          {save.isPending ? "Saving…" : "Save"}
        </Button>
      }
    >
      <SettingRow id="proxy-enabled" label="Use a proxy">
        <Switch
          id="proxy-enabled"
          checked={shown.enabled ?? false}
          onCheckedChange={(enabled) => edit({ enabled })}
          disabled={saved.isPending}
        />
      </SettingRow>
      <div className="grid grid-cols-2 gap-3">
        {FIELDS.map(({ key, label, placeholder, hint }) => (
          <div key={key} className="space-y-1.5">
            <Label htmlFor={`proxy-${key}`} className="text-xs">
              {label}
            </Label>
            <Input
              id={`proxy-${key}`}
              placeholder={placeholder}
              value={shown[key] ?? ""}
              onChange={(e) => edit({ [key]: e.target.value || null })}
              disabled={!shown.enabled}
            />
            {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
          </div>
        ))}
      </div>
      {saved.isError && (
        <p className="text-xs text-destructive">Couldn't read the proxy: {saved.error.message}</p>
      )}
      {save.error && (
        <p className="text-xs text-destructive">Couldn't save: {save.error.message}</p>
      )}
    </Section>
  );
}
