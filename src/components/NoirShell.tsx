import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { getPrefs, pushPrefs } from "@/lib/noirPrefs";
import { NoirTitlebar, type Destination, DESTS_WITH_PANEL } from "./NoirTitlebar";
import { WorkspaceSidebar } from "./WorkspaceSidebar";
import { FileTreePanel } from "./FileTreePanel";
import { FileEditorMain } from "./FileEditorMain";
import { AgentGrid } from "./AgentGrid";
import { ThreadView } from "./ThreadView";
import { DashboardView } from "./DashboardView";
import { Settings } from "./Settings";
import { CCAgents } from "./CCAgents";
import { UsageDashboard } from "./UsageDashboard";
import { MCPManager } from "./MCPManager";
import { SlashCommandsManager } from "./SlashCommandsManager";
import type { Project, Session } from "@/lib/api";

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
    pushPrefs(getPrefs());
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
      })
    );
  };

  const showPanel = DESTS_WITH_PANEL.includes(dest) && !collapsed;

  return (
    <div className="h-screen flex flex-col bg-[#0a0a0c] text-foreground overflow-hidden">
      <NoirTitlebar
        active={dest}
        onNavigate={setDest}
        onToggleSidebar={() => setCollapsed((c) => !c)}
        onToggleWidget={() => invoke("toggle_floating").catch(() => {})}
      />
      <div className="flex-1 flex min-h-0">
        {showPanel &&
          (dest === "files" ? (
            <FileTreePanel selected={selectedFile} onSelect={setSelectedFile} />
          ) : (
            <WorkspaceSidebar
              activePath={workspace?.path}
              activeSessionId={session?.id}
              extraWorkspaces={extraWorkspaces}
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
          ))}
        <div className="flex-1 min-w-0 min-h-0">
          {/* AgentGrid stays mounted so agents keep running across navigation */}
          <div className={dest === "code" ? "h-full" : "hidden"}>
            <AgentGrid cwd={workspace?.path} onPickWorkspace={pickWorkspace} />
          </div>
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
                  new CustomEvent("noir:focus-agent", { detail: { sessionId } })
                );
              }}
            />
          )}
          {dest === "settings" && <Settings onBack={() => setDest("code")} />}
        </div>
      </div>
    </div>
  );
}
