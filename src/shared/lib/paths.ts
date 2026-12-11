/** The last segment of a Windows or POSIX path (`C:\dev\noir` → `noir`); the path itself if it has none. */
export function baseName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}
