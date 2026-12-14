import { Badge } from "@/shared/ui/badge";
import { Card } from "@/shared/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { EVENT_INFO } from "../model";
import { HOOK_TEMPLATES, type HookTemplate } from "../templates";

/** Ready-made hooks to add to the editor (nothing is saved until you Save). */
export function TemplatesDialog({
  onPick,
  onClose,
}: {
  onPick: (template: HookTemplate) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Hook templates</DialogTitle>
          <DialogDescription>
            PowerShell hooks to start from. Each is added to the editor for you to adjust and save.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {HOOK_TEMPLATES.map((template) => (
            <Card
              key={template.id}
              className="p-4 cursor-pointer hover:bg-accent space-y-1"
              onClick={() => {
                onPick(template);
                onClose();
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-medium">{template.name}</h4>
                <Badge variant="outline">
                  {EVENT_INFO[template.event].label}
                  {template.matcher && ` · ${template.matcher}`}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">{template.description}</p>
            </Card>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
