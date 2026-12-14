import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ipc } from "@/platform/ipc";
import { fileSaved, type Draft } from "./files.store";

const fileKey = (path: string) => ["claude-files", "file", path];

/** `~/.claude`, the root of the tree. */
export function useClaudeDir() {
  return useQuery({
    queryKey: ["claude-files", "root"],
    queryFn: async () => `${(await ipc.getHomeDirectory()).replace(/[\\/]+$/, "")}\\.claude`,
    staleTime: Infinity,
  });
}

/** A folder's entries, folders first. Read again when the window regains focus. */
export function useDirectory(path: string) {
  return useQuery({
    queryKey: ["claude-files", "dir", path],
    queryFn: () => ipc.listDirectoryContents(path),
  });
}

/** A file's text as it is on disk. */
export function useFile(path: string) {
  return useQuery({ queryKey: fileKey(path), queryFn: () => ipc.filesRead(path) });
}

/** Writes a draft to its own file, whichever file is open by the time it finishes. */
export function useSaveFile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ path, text }: Draft) => ipc.filesWrite(path, text),
    onSuccess: (_, { path, text }) => {
      queryClient.setQueryData(fileKey(path), text);
      fileSaved(path, text);
    },
  });
}
