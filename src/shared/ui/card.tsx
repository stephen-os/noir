import * as React from "react";
import { cn } from "@/shared/lib/utils";

/** A bordered container in the card colours. */
const Card = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn("rounded-lg border shadow-xs", className)}
      style={{
        borderColor: "var(--color-border)",
        backgroundColor: "var(--color-card)",
        color: "var(--color-card-foreground)",
      }}
      {...props}
    />
  ),
);
Card.displayName = "Card";

/**
 * CardContent component - Main content area of a card
 */
const CardContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn("p-6 pt-0", className)} {...props} />
  ),
);
CardContent.displayName = "CardContent";

export { Card, CardContent };
