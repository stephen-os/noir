import { useEffect, useState, lazy, Suspense } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { getPrefs, pushPrefs } from "@/lib/noirPrefs";
import { logError } from "@/lib/logError";
import { NoirTitlebar, type Destination, DESTS_WITH_PANEL } from "./NoirTitlebar";
import { WorkspaceSidebar } from "./WorkspaceSidebar";
import { FileTreePanel } from "./FileTreePanel";
import { AgentGrid } from "./AgentGrid";
import { ErrorBoundary } from "./ErrorBoundary";
import type { Project, Session } from "@/lib/api";

// Non-default destinations load on demand — this keeps the heavy editor/syntax
// vendors (pulled in by Agents and Files) out of the initial bundle.
const FileEditorMain = lazy(() =>
  import("./FileEditorMain").then((m) => ({ default: m.FileEditorMain })),
);
const WorkspacesManager = lazy(() =>
  import("./WorkspacesManager").then((m) => ({ default: m.WorkspacesManager })),
);
const ThreadView = lazy(() => import("./ThreadView").then((m) => ({ default: m.ThreadView })));
const DashboardView = lazy(() =>
  import("./DashboardView").then((m) => ({ default: m.DashboardView })),
);
const Settings = lazy(() => import("./Settings").then((m) => ({ default: m.Settings })));
const CCAgents = lazy(() => import("./CCAgents").then((m) => ({ default: m.CCAgents })));
const UsageDashboard = lazy(() =>
  import("./UsageDashboard").then((m) => ({ default: m.UsageDashboard })),
);
const MCPManager = lazy(() => import("./MCPManager").then((m) => ({ default: m.MCPManager })));
const SlashCommandsManager = lazy(() =>
  import("./SlashCommandsManager").then((m) => ({ default: m.SlashCommandsManager })),
);

/**
 * noir's shell: a top icon-nav bar selects the destination; a contextual left
 * panel (Workspaces on Code/Threads, ~/.claude tree on Files) sits where needed;
 * the main area shows the destination's content. AgentGrid stays mounted so
 * agents keep running as you navigate.
 */
export function NoirShell() {
  const [dest, setDest] = useState<Destination>("code");
  const [collapsed, setCollapsed] = useState(false);
  const [workspace, setWorkspace] = useState<Project | null>(() => {
    try {
      const raw = localStorage.getItem("noir:workspace");
      if (raw) return JSON.parse(raw) as Project;
    } catch {
      /* ignore */
    }
    return null;
  });
  const [extraWorkspaces, setExtraWorkspaces] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem("noir:extraWorkspaces");
      if (raw) return JSON.parse(raw) as string[];
    } catch {
      /* ignore */
    }
    return [];
  });
  const [hiddenProjects, setHiddenProjects] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem("noir:hiddenProjects");
      if (raw) return new Set(JSON.parse(raw) as string[]);
    } catch {
      /* ignore */
    }
    return new Set();
  });
  const [session, setSession] = useState<Session | null>(null);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem("noir:workspace", JSON.stringify(workspace));
    } catch {
      /* ignore */
    }
  }, [workspace]);
  useEffect(() => {
    try {
      localStorage.setItem("noir:extraWorkspaces", JSON.stringify(extraWorkspaces));
    } catch {
      /* ignore */
    }
  }, [extraWorkspaces]);
  useEffect(() => {
    try {
      localStorage.setItem("noir:hiddenProjects", JSON.stringify([...hiddenProjects]));
    } catch {
      /* ignore */
    }
  }, [hiddenProjects]);
  useEffect(() => {
    pushPrefs(getPrefs());
  }, []);
  // Tray "Go to a waiting agent" → jump to that card in Code view.
  useEffect(() => {
    const un = listen<string>("tray:focus-needs-you", (ev) => {
      setDest("code");
      window.dispatchEvent(
        new CustomEvent("noir:focus-agent", { detail: { agentId: ev.payload } }),
      );
    });
    return () => {
      un.then((f) => f());
    };
  }, []);

  const addWorkspace = (path: string) => {
    setExtraWorkspaces((w) => (w.includes(path) ? w : [path, ...w]));
    setWorkspace({ id: path, path, sessions: [], created_at: 0 });
    setDest("code");
  };

  const removeWorkspace = (path: string) => {
    setExtraWorkspaces((w) => w.filter((p) => p !== path));
    setWorkspace((cur) => (cur?.path === path ? null : cur));
  };

  // Hide/show a ~/.claude project in the Code/Threads rail (never deletes it).
  const toggleHiddenProject = (id: string) =>
    setHiddenProjects((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  const openWorkspace = (p: Project) => {
    setWorkspace(p);
    setDest("code");
  };

  const pickWorkspace = async () => {
    try {
      const sel = await open({ directory: true, multiple: false });
      if (typeof sel === "string") addWorkspace(sel);
    } catch {
      /* cancelled */
    }
  };

  // Double-click a workspace → open a terminal there.
  const openTerminal = (p: Project) => {
    setWorkspace(p);
    setDest("code");
    window.dispatchEvent(new CustomEvent("noir:open-agent", { detail: { cwd: p.path } }));
  };

  // Double-click a conversation → open a terminal in its workspace, resuming it.
  const resumeInTerminal = (s: Session, p: Project) => {
    setWorkspace(p);
    setDest("code");
    window.dispatchEvent(
      new CustomEvent("noir:open-agent", {
        detail: {
          cwd: s.project_path || p.path,
          initCommand: `claude --resume ${s.id}`,
          name: s.first_message ? s.first_message.slice(0, 24) : "resume",
        },
      }),
    );
  };

  const showPanel = DESTS_WITH_PANEL.includes(dest) && !collapsed;

  return (
    <div className="h-screen flex flex-col bg-background text-foreground overflow-hidden">
      <NoirTitlebar
        active={dest}
        onNavigate={setDest}
        onToggleSidebar={() => setCollapsed((c) => !c)}
        onToggleWidget={() => invoke("toggle_floating").catch(logError("toggle_floating"))}
      />
      <div className="flex-1 flex min-h-0">
        {/* Panels and views get their own error boundaries: an error that reached
            the root one would unmount AgentGrid and kill every agent's PTY. */}
        {showPanel && (
          <ErrorBoundary key={dest === "files" ? "files-panel" : "workspace-panel"}>
            {dest === "files" ? (
              <FileTreePanel selected={selectedFile} onSelect={setSelectedFile} />
            ) : (
              <WorkspaceSidebar
                activePath={workspace?.path}
                activeSessionId={session?.id}
                extraWorkspaces={extraWorkspaces}
                hiddenProjects={hiddenProjects}
                onSelect={setWorkspace}
                onAddWorkspace={addWorkspace}
                onRemoveWorkspace={removeWorkspace}
                onOpenSession={(s, p) => {
                  setWorkspace(p);
                  setSession(s);
                  setDest("threads");
                }}
                onOpenTerminal={openTerminal}
                onResumeInTerminal={resumeInTerminal}
              />
            )}
          </ErrorBoundary>
        )}
        <div className="flex-1 min-w-0 min-h-0">
          {/* AgentGrid stays mounted so agents keep running across navigation */}
          <div className={dest === "code" ? "h-full" : "hidden"}>
            <AgentGrid cwd={workspace?.path} onPickWorkspace={pickWorkspace} />
          </div>
          {dest !== "code" && (
            <ErrorBoundary key={dest}>
              <Suspense
                fallback={
                  <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
                    Loading…
                  </div>
                }
              >
                {dest === "workspaces" && (
                  <WorkspacesManager
                    extraWorkspaces={extraWorkspaces}
                    hiddenProjects={hiddenProjects}
                    onAddWorkspace={addWorkspace}
                    onRemoveWorkspace={removeWorkspace}
                    onToggleHidden={toggleHiddenProject}
                    onOpen={openWorkspace}
                  />
                )}
                {dest === "threads" && (
                  <ThreadView
                    session={session}
                    onBack={() => setDest("code")}
                    onResume={
                      session
                        ? () =>
                            resumeInTerminal(session, {
                              id: session.project_id,
                              path: session.project_path,
                              sessions: [],
                              created_at: 0,
                            })
                        : undefined
                    }
                  />
                )}
                {dest === "agents" && <CCAgents onBack={() => setDest("code")} />}
                {dest === "files" && <FileEditorMain path={selectedFile} />}
                {dest === "usage" && <UsageDashboard onBack={() => setDest("code")} />}
                {dest === "mcp" && <MCPManager onBack={() => setDest("code")} />}
                {dest === "commands" && <SlashCommandsManager />}
                {dest === "dashboard" && (
                  <DashboardView
                    onBack={() => setDest("code")}
                    onJump={(sessionId) => {
                      setDest("code");
                      window.dispatchEvent(
                        new CustomEvent("noir:focus-agent", { detail: { sessionId } }),
                      );
                    }}
                  />
                )}
                {dest === "settings" && <Settings onBack={() => setDest("code")} />}
              </Suspense>
            </ErrorBoundary>
          )}
        </div>
      </div>
    </div>
  );
}
