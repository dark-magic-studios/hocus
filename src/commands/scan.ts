import path from "node:path";
import fsExtra from "fs-extra";
const { ensureDir, pathExists, readJson, writeJson } = fsExtra;
import { log } from "../utils/log.js";
import { GLOBAL_PROJECT_PROFILE_FILE, globalProjectDir } from "../utils/paths.js";
import { buildProjectProfile, type ProjectProfile } from "../scanners/detect-stack.js";

export interface ScanOptions {
  repoRoot: string;
  projectName?: string;
  dryRun?: boolean;
}

function diffProfile(prev: ProjectProfile | null, next: ProjectProfile): string[] {
  if (!prev) return ["(new profile)"];
  const changes: string[] = [];
  if (JSON.stringify(prev.stack) !== JSON.stringify(next.stack)) changes.push(`stack: ${JSON.stringify(prev.stack)} → ${JSON.stringify(next.stack)}`);
  if (JSON.stringify(prev.commands) !== JSON.stringify(next.commands)) changes.push(`commands: ${JSON.stringify(prev.commands)} → ${JSON.stringify(next.commands)}`);
  if (JSON.stringify(prev.conventions) !== JSON.stringify(next.conventions)) changes.push(`conventions: ${JSON.stringify(prev.conventions)} → ${JSON.stringify(next.conventions)}`);
  if (prev.linearWorkspace !== next.linearWorkspace) changes.push(`linearWorkspace: ${prev.linearWorkspace ?? "-"} → ${next.linearWorkspace ?? "-"}`);
  return changes;
}

/**
 * `hocus scan` — (re)scan the repo into the global project profile at
 * ~/.hocus/projects/<name>/profile.json. The profile is the single contract
 * feeding persona selection, the gate command, and the dashboard.
 */
export async function runScan({ repoRoot, projectName, dryRun }: ScanOptions): Promise<void> {
  const name = projectName ?? path.basename(repoRoot);
  const profile = await buildProjectProfile(repoRoot, name);
  const profileFile = GLOBAL_PROJECT_PROFILE_FILE(name);

  const prev = (await readJson(profileFile).catch(() => null)) as ProjectProfile | null;
  const changes = diffProfile(prev, profile);
  if (changes.length) {
    for (const c of changes) log.info(`profile change — ${c}`);
  } else {
    log.info("profile unchanged");
  }

  if (dryRun) {
    log.planned(path.relative(globalProjectDir(name), profileFile) || profileFile, "profile.json");
    return;
  }
  await ensureDir(globalProjectDir(name));
  await writeJson(profileFile, profile, { spaces: 2 });
  log.ok(`profile written → ${profileFile}`);
}
