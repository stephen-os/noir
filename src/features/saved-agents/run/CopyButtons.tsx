import { Copy } from "lucide-react";
import { Button } from "@/shared/ui/button";

/** Copies a run's output as stream-json lines or as Markdown. */
export function CopyButtons({ jsonl, markdown }: { jsonl: () => string; markdown: () => string }) {
  const copy = (text: string) => void navigator.clipboard.writeText(text);
  return (
    <>
      <Button size="sm" variant="ghost" title="Copy as JSONL" onClick={() => copy(jsonl())}>
        <Copy className="h-3.5 w-3.5 mr-1.5" /> JSONL
      </Button>
      <Button size="sm" variant="ghost" title="Copy as Markdown" onClick={() => copy(markdown())}>
        <Copy className="h-3.5 w-3.5 mr-1.5" /> Markdown
      </Button>
    </>
  );
}
