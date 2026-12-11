/** The last segment of a Windows or POSIX path (`C:\dev\noir` → `noir`); the path itself if it has none. */
export function baseName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

/**
 * A key for comparing Windows paths: case-insensitive, either slash, no trailing
 * separator. `C:\Dev\noir\` and `c:/dev/noir` get the same key.
 */
export function pathKey(path: string): string {
  return path.replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
}
