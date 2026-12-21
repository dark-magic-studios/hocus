import fs from "node:fs";
import path from "node:path";

/**
 * Walks up from `startDir` to the nearest directory that looks like a hocus
 * project. Markers, in priority order:
 * - a `.hocus/` directory (covers both pre-pivot projects and repos carrying
 *   the `{ "global": true }` pointer after the meta-harness pivot)
 * - a soul file at the top level (`SOUL.md` or `*.soul.md`)
 *
 * Returns null when no marker exists above `startDir` (e.g. running outside
 * any project). Used by `hocus mcp` so the server works from any subfolder.
 */
export function findProjectRoot(startDir: string): string | null {
  let dir = path.resolve(startDir);
  while (true) {
    if (isProjectMarker(dir)) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function isProjectMarker(dir: string): boolean {
  try {
    if (fs.statSync(path.join(dir, ".hocus")).isDirectory()) return true;
  } catch {
    // no .hocus directory here; soul files below may still mark the project
  }
  try {
    return fs
      .readdirSync(dir)
      .some((entry) => entry === "SOUL.md" || entry.endsWith(".soul.md"));
  } catch {
    return false;
  }
}
