import { Loader2, Save, type LucideIcon } from "lucide-react";
import { Button, type ButtonProps } from "@/shared/ui/button";

/**
 * A button that saves: its icon turns into a spinner while `pending`, and it
 * can't be pressed again meanwhile. The icon is sized to the button.
 */
export function SaveButton({
  pending,
  icon: Icon = Save,
  disabled,
  children = "Save",
  ...props
}: ButtonProps & { pending: boolean; icon?: LucideIcon }) {
  const iconClass = props.size === "sm" ? "h-3.5 w-3.5 mr-1.5" : "h-4 w-4 mr-2";
  return (
    <Button disabled={disabled || pending} {...props}>
      {pending ? (
        <Loader2 className={`${iconClass} animate-spin`} />
      ) : (
        <Icon className={iconClass} />
      )}
      {children}
    </Button>
  );
}
