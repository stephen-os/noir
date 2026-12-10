import { lazy, type ComponentType } from "react";
import {
  BarChart3,
  Bot,
  Command,
  FolderTree,
  Folders,
  LayoutDashboard,
  MessagesSquare,
  Network,
  Settings,
  SquareTerminal,
  type LucideIcon,
} from "lucide-react";
import type { ViewId } from "@/shared/navigation";
import { CodeView } from "@/views/code/CodeView";
import { ClaudeFilesPanel } from "@/views/panels/ClaudeFilesPanel";
import { WorkspacesPanel } from "@/views/panels/WorkspacesPanel";

/** Left panels. Views that name the same panel share one, so it keeps its state as you switch. */
export const PANELS = {
  workspaces: WorkspacesPanel,
  "claude-files": ClaudeFilesPanel,
} satisfies Record<string, ComponentType>;

export interface ViewDef {
  id: ViewId;
  label: string;
  icon: LucideIcon;
  /** Where the nav shows it: the main group, the tools group, or the right end. */
  group: "primary" | "tools" | "end";
  component: ComponentType;
  panel?: keyof typeof PANELS;
  /** Mounted at startup and never unmounted, so the agents keep running. */
  keepAlive?: boolean;
}

/** A view loaded on first visit, which keeps heavy vendors out of the startup bundle. */
function lazyView<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  return lazy(() => load().then((m) => ({ default: m[name] })));
}

/** Every top-nav view, in nav order: the single source of truth for the nav and the shell. */
export const VIEWS: ViewDef[] = [
  {
    id: "workspaces",
    label: "Workspaces",
    icon: Folders,
    group: "primary",
    component: lazyView(() => import("@/views/workspaces/WorkspacesView"), "WorkspacesView"),
  },
  {
    id: "code",
    label: "Code",
    icon: SquareTerminal,
    group: "primary",
    component: CodeView,
    panel: "workspaces",
    keepAlive: true,
  },
  {
    id: "threads",
    label: "Threads",
    icon: MessagesSquare,
    group: "primary",
    component: lazyView(() => import("@/views/threads/ThreadsView"), "ThreadsView"),
    panel: "workspaces",
  },
  {
    id: "saved-agents",
    label: "Agents",
    icon: Bot,
    group: "primary",
    component: lazyView(() => import("@/views/saved-agents/SavedAgentsView"), "SavedAgentsView"),
  },
  {
    id: "files",
    label: "Files (.claude)",
    icon: FolderTree,
    group: "tools",
    component: lazyView(() => import("@/views/files/FilesView"), "FilesView"),
    panel: "claude-files",
  },
  {
    id: "usage",
    label: "Usage & cost",
    icon: BarChart3,
    group: "tools",
    component: lazyView(() => import("@/views/usage/UsageView"), "UsageView"),
  },
  {
    id: "mcp",
    label: "MCP servers",
    icon: Network,
    group: "tools",
    component: lazyView(() => import("@/views/mcp/McpView"), "McpView"),
  },
  {
    id: "commands",
    label: "Slash commands",
    icon: Command,
    group: "tools",
    component: lazyView(() => import("@/views/commands/CommandsView"), "CommandsView"),
  },
  {
    id: "dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    group: "tools",
    component: lazyView(() => import("@/views/dashboard/DashboardView"), "DashboardView"),
  },
  {
    id: "settings",
    label: "Settings",
    icon: Settings,
    group: "end",
    component: lazyView(() => import("@/views/settings/SettingsView"), "SettingsView"),
  },
];

export function viewById(id: ViewId): ViewDef {
  const view = VIEWS.find((v) => v.id === id);
  if (!view) throw new Error(`No view "${id}" in VIEWS`);
  return view;
}
