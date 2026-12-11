import { useEffect, useState, type MouseEvent } from "react";
import { Minus, PanelLeft, PictureInPicture2, Square, X } from "lucide-react";
import noirLogo from "@/assets/noir-logo.png";
import { logError } from "@/shared/lib/logError";
import {
  closeWindow,
  isMaximized,
  minimizeMainWindow,
  onResized,
  toggleFloatingWidget,
  toggleMaximize,
} from "@/platform/window";
import { togglePanel } from "@/shared/navigation";
import { NavBar } from "./NavBar";

/** Runs `action` without letting the click reach the drag region; logs a failure. */
const click = (name: string, action: () => unknown) => (e: MouseEvent) => {
  e.stopPropagation();
  Promise.resolve().then(action).catch(logError(name));
};

function useIsMaximized() {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    const update = () => isMaximized().then(setMaximized).catch(logError("isMaximized"));
    update();
    return onResized(update);
  }, []);
  return maximized;
}

const controlClass =
  "w-11 flex items-center justify-center text-muted-foreground hover:bg-accent hover:text-foreground";

/**
 * Windows-style titlebar that is also the app's navigation: the panel toggle,
 * brand and view groups on the left; the widget toggle, Preferences and the window
 * controls on the right. The empty space drags the window.
 */
export function Titlebar() {
  const maximized = useIsMaximized();

  return (
    <div
      data-tauri-drag-region
      className="h-10 flex items-center justify-between bg-background border-b border-border/60 select-none"
    >
      <div className="flex items-center gap-1 pl-2 tauri-no-drag">
        <button
          onClick={click("togglePanel", togglePanel)}
          title="Toggle panel"
          className="p-1.5 rounded hover:bg-accent/50 text-muted-foreground"
        >
          <PanelLeft size={16} />
        </button>
        <img src={noirLogo} alt="Noir" className="h-6 w-6 rounded-full object-cover" />
        <span className="text-sm font-semibold tracking-tight px-1">Noir</span>
        <div className="w-px h-5 bg-border/50 mx-1" />
        <NavBar group="work" />
        <div className="w-px h-5 bg-border/50 mx-1" />
        <NavBar group="monitor" />
        <div className="w-px h-5 bg-border/50 mx-1" />
        <NavBar group="claude" />
      </div>

      <div className="flex items-stretch tauri-no-drag">
        <div className="flex items-center gap-1 pr-1">
          <button
            onClick={click("toggleFloatingWidget", toggleFloatingWidget)}
            title="Floating status widget"
            className="p-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent/50"
          >
            <PictureInPicture2 size={16} />
          </button>
          <NavBar group="noir" />
        </div>
        <div className="flex items-stretch">
          <button
            onClick={click("minimizeMainWindow", minimizeMainWindow)}
            title="Minimize"
            className={controlClass}
          >
            <Minus size={15} />
          </button>
          <button
            onClick={click("toggleMaximize", toggleMaximize)}
            title={maximized ? "Restore" : "Maximize"}
            className={controlClass}
          >
            <Square size={12} />
          </button>
          <button
            onClick={click("closeWindow", closeWindow)}
            title="Close (hides to tray)"
            className="w-11 flex items-center justify-center text-muted-foreground hover:bg-destructive hover:text-destructive-foreground"
          >
            <X size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
