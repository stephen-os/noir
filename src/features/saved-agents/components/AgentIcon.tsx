import { createElement } from "react";
import { iconFor } from "../icons";

/** An agent's icon by its stored name. */
export function AgentIcon({ name, className }: { name: string; className?: string }) {
  return createElement(iconFor(name), { className });
}
