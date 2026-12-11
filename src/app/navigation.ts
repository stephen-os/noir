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
  SlidersHorizontal,
  SquareTerminal,
  Webhook,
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

/**
 * The nav's groups (docs/architecture.md P6): your work, watching it, Claude
 * Code's own configuration, and noir's preferences at the right end.
 */
export type NavGroup = "work" | "monitor" | "claude" | "noir";

export interface ViewDef {
  id: ViewId;
  label: string;
  icon: LucideIcon;
  group: NavGroup;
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
  // Work
  {
    id: "workspaces",
    label: "Workspaces",
    icon: Folders,
    group: "work",
    component: lazyView(() => import("@/views/workspaces/WorkspacesView"), "WorkspacesView"),
  },
  {
    id: "code",
    label: "Code",
    icon: SquareTerminal,
    group: "work",
    component: CodeView,
    panel: "workspaces",
    keepAlive: true,
  },
  {
    id: "threads",
    label: "Threads",
    icon: MessagesSquare,
    group: "work",
    component: lazyView(() => import("@/views/threads/ThreadsView"), "ThreadsView"),
    panel: "workspaces",
  },
  // Monitor
  {
    id: "dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    group: "monitor",
    component: lazyView(() => import("@/views/dashboard/DashboardView"), "DashboardView"),
  },
  {
    id: "usage",
    label: "Usage & cost",
    icon: BarChart3,
    group: "monitor",
    component: lazyView(() => import("@/views/usage/UsageView"), "UsageView"),
  },
  // Claude Code
  {
    id: "claude-settings",
    label: "Claude settings",
    icon: SlidersHorizontal,
    group: "claude",
    component: lazyView(
      () => import("@/views/claude-settings/ClaudeSettingsView"),
      "ClaudeSettingsView",
    ),
  },
  {
    id: "hooks",
    label: "Hooks",
    icon: Webhook,
    group: "claude",
    component: lazyView(() => import("@/views/hooks/HooksView"), "HooksView"),
  },
  {
    id: "mcp",
    label: "MCP servers",
    icon: Network,
    group: "claude",
    component: lazyView(() => import("@/views/mcp/McpView"), "McpView"),
  },
  {
    id: "commands",
    label: "Slash commands",
    icon: Command,
    group: "claude",
    component: lazyView(() => import("@/views/commands/CommandsView"), "CommandsView"),
  },
  {
    id: "files",
    label: "Files (.claude)",
    icon: FolderTree,
    group: "claude",
    component: lazyView(() => import("@/views/files/FilesView"), "FilesView"),
    panel: "claude-files",
  },
  {
    id: "saved-agents",
    label: "Saved agents",
    icon: Bot,
    group: "claude",
    component: lazyView(() => import("@/views/saved-agents/SavedAgentsView"), "SavedAgentsView"),
  },
  // noir
  {
    id: "preferences",
    label: "Preferences",
    icon: Settings,
    group: "noir",
    component: lazyView(() => import("@/views/preferences/PreferencesView"), "PreferencesView"),
  },
];

export function viewById(id: ViewId): ViewDef {
  const view = VIEWS.find((v) => v.id === id);
  if (!view) throw new Error(`No view "${id}" in VIEWS`);
  return view;
}
