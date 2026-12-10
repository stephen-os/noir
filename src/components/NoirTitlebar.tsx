import { getCurrentWindow } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import {
  PanelLeft,
  Minus,
  Square,
  X,
  SquareTerminal,
  MessagesSquare,
  Bot,
  Folders,
  FolderTree,
  BarChart3,
  Network,
  Command,
  LayoutDashboard,
  PictureInPicture2,
  Settings as SettingsIcon,
  type LucideIcon,
} from "lucide-react";
import noirLogo from "../assets/noir-logo.png";

export type Destination =
  | "workspaces"
  | "code"
  | "threads"
  | "agents"
  | "files"
  | "usage"
  | "mcp"
  | "commands"
  | "dashboard"
  | "settings";

/** Destinations that get a contextual left panel. */
export const DESTS_WITH_PANEL: Destination[] = ["code", "threads", "files"];

interface Props {
  active: Destination;
  onNavigate: (d: Destination) => void;
  onToggleSidebar: () => void;
  onToggleWidget: () => void;
}

const PRIMARY: { id: Destination; icon: LucideIcon; label: string }[] = [
  { id: "workspaces", icon: Folders, label: "Workspaces" },
  { id: "code", icon: SquareTerminal, label: "Code" },
  { id: "threads", icon: MessagesSquare, label: "Threads" },
  { id: "agents", icon: Bot, label: "Agents" },
];
const TOOLS: { id: Destination; icon: LucideIcon; label: string }[] = [
  { id: "files", icon: FolderTree, label: "Files (.claude)" },
  { id: "usage", icon: BarChart3, label: "Usage & cost" },
  { id: "mcp", icon: Network, label: "MCP servers" },
  { id: "commands", icon: Command, label: "Slash commands" },
  { id: "dashboard", icon: LayoutDashboard, label: "Dashboard" },
];

/**
 * Windows-style titlebar that doubles as the app's primary navigation: a row of
 * destination icons (left), window/utility actions + window controls (right).
 */
export function NoirTitlebar({ active, onNavigate, onToggleSidebar, onToggleWidget }: Props) {
  const win = getCurrentWindow();

  const navBtn = ({
    id,
    icon: Icon,
    label,
  }: {
    id: Destination;
    icon: LucideIcon;
    label: string;
  }) => (
    <button
      key={id}
      onClick={(e) => {
        e.stopPropagation();
        onNavigate(id);
      }}
      title={label}
      className={`p-2 rounded-md transition-colors tauri-no-drag ${
        active === id
          ? "bg-white/10 text-foreground"
          : "text-muted-foreground hover:text-foreground hover:bg-white/5"
      }`}
    >
      <Icon size={16} />
    </button>
  );

  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    fn();
  };

  return (
    <div
      data-tauri-drag-region
      className="h-10 flex items-center justify-between bg-background border-b border-border/60 select-none"
    >
      {/* Left: panel toggle + brand + destination icons */}
      <div className="flex items-center gap-1 pl-2 tauri-no-drag">
        <button
          onClick={stop(onToggleSidebar)}
          title="Toggle panel"
          className="p-1.5 rounded hover:bg-white/5 text-muted-foreground"
        >
          <PanelLeft size={16} />
        </button>
        <img src={noirLogo} alt="Noir" className="h-6 w-6 rounded-full object-cover" />
        <span className="text-sm font-semibold tracking-tight px-1">Noir</span>
        <div className="w-px h-5 bg-border/50 mx-1" />
        {PRIMARY.map(navBtn)}
        <div className="w-px h-5 bg-border/50 mx-1" />
        {TOOLS.map(navBtn)}
      </div>

      {/* Right: utilities + window controls */}
      <div className="flex items-stretch tauri-no-drag">
        <div className="flex items-center gap-1 pr-1">
          <button
            onClick={stop(onToggleWidget)}
            title="Floating status widget"
            className="p-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-white/5"
          >
            <PictureInPicture2 size={16} />
          </button>
          {navBtn({ id: "settings", icon: SettingsIcon, label: "Settings" })}
        </div>
        <div className="flex items-stretch">
          <button
            onClick={stop(() => invoke("minimize_main_window"))}
            title="Minimize"
            className="w-11 flex items-center justify-center text-muted-foreground hover:bg-white/10 hover:text-foreground"
          >
            <Minus size={15} />
          </button>
          <button
            onClick={stop(async () =>
              (await win.isMaximized()) ? win.unmaximize() : win.maximize(),
            )}
            title="Maximize"
            className="w-11 flex items-center justify-center text-muted-foreground hover:bg-white/10 hover:text-foreground"
          >
            <Square size={12} />
          </button>
          <button
            onClick={stop(() => win.close())}
            title="Close (hides to tray)"
            className="w-11 flex items-center justify-center text-muted-foreground hover:bg-red-600 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
