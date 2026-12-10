import { Titlebar } from "./Titlebar";
import { ViewHost } from "./ViewHost";

/** The main window: the titlebar (with the nav) above the current view. */
export function Shell() {
  return (
    <div className="h-screen flex flex-col bg-background text-foreground overflow-hidden">
      <Titlebar />
      <ViewHost />
    </div>
  );
}
