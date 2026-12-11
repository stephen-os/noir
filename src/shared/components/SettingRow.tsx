import type { ReactNode } from "react";
import { Label } from "@/shared/ui/label";

/** One setting: its label and description on the left, its control on the right. */
export function SettingRow({
  id,
  label,
  description,
  children,
}: {
  /** The control's id, so clicking the label focuses or toggles it. */
  id?: string;
  label: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0 space-y-0.5">
        <Label htmlFor={id}>{label}</Label>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      {children}
    </div>
  );
}
