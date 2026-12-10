import { useEffect, useState } from "react";
import { api, type Project } from "@/lib/api";

/**
 * Live list of ~/.claude projects, plus the project and picked-folder paths that
 * no longer exist on disk (deleted or moved folders). Re-reads every 5s, on
 * window focus (skipped while the window is hidden) and on
 * `noir:projects-changed`. Read-only: nothing is ever deleted here.
 *
 * @param extraWorkspaces - Picked folder paths to check alongside the projects
 */
export function useLiveProjects(extraWorkspaces: string[] | undefined) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [missing, setMissing] = useState<Set<string>>(new Set());

  useEffect(() => {
    const refresh = () => {
      if (document.hidden) return;
      api
        .listProjects()
        .then(setProjects)
        .catch(() => setProjects([]));
    };
    refresh();
    const timer = setInterval(refresh, 5000);
    window.addEventListener("focus", refresh);
    window.addEventListener("noir:projects-changed", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("noir:projects-changed", refresh);
    };
  }, []);

  // Only paths that were checked and not found count as missing, so rows that
  // haven't been checked yet still show (no flicker on first load).
  useEffect(() => {
    const paths = [...projects.map((p) => p.path), ...(extraWorkspaces ?? [])];
    let stale = false;
    api
      .existingDirs(paths)
      .then((found) => {
        if (stale) return;
        const ok = new Set(found);
        setMissing(new Set(paths.filter((p) => !ok.has(p))));
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [projects, extraWorkspaces]);

  return { projects, missing };
}
