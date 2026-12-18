import path from "node:path";
import fsExtra from "fs-extra";
const { pathExists, readdir, readFile, writeFile, ensureDir, copy, readJson, writeJson } = fsExtra;
import { createHash } from "node:crypto";
import { log } from "../utils/log.js";
import {
  GLOBAL_HOCUS_DIR,
  GLOBAL_MEMORY_DIR,
  GLOBAL_PERSONAS_DIR,
  GLOBAL_POTIONS_DIR,
  PROJECT_CONFIG_FILE,
  PROJECT_POINTER_CONFIG,
} from "../utils/paths.js";

export interface MigrateOptions {
  repoRoot: string;
  /** Print the plan without touching the filesystem. Default when --apply is absent. */
  dryRun?: boolean;
  /** Actually move files. Requires the user's explicit per-repo approval; never overwrites. */
  apply?: boolean;
}

interface PlannedMove {
  from: string;
  to: string;
  conflict: boolean;
}

const hash = (content: string) => createHash("sha256").update(content).digest("hex");

/**
 * `hocus migrate-global` — moves an existing per-project .hocus state into
 * the global ~/.hocus working directory (meta-harness pivot). Dry-run by
 * default; `--apply` performs the move but NEVER overwrites: on conflict the
 * incoming file is written beside the existing one as `<name>.new`, and the
 * repo keeps a pointer config (`{ "global": true }`) so tooling still finds
 * .hocus. Nothing is deleted.
 */
export async function runMigrateGlobal({ repoRoot, dryRun, apply }: MigrateOptions): Promise<void> {
  const projectDir = path.join(repoRoot, ".hocus");
  if (!(await pathExists(projectDir))) {
    log.info("no per-project .hocus directory — nothing to migrate");
    return;
  }

  const moves: PlannedMove[] = [];
  const subdirs: [string, string][] = [
    ["personas", GLOBAL_PERSONAS_DIR],
    ["memory", GLOBAL_MEMORY_DIR],
    ["_potions", GLOBAL_POTIONS_DIR],
  ];
  for (const [sub, destDir] of subdirs) {
    const fromDir = path.join(projectDir, sub);
    if (!(await pathExists(fromDir))) continue;
    for (const entry of await readdir(fromDir)) {
      const from = path.join(fromDir, entry);
      const to = path.join(destDir, entry);
      let conflict = false;
      if (await pathExists(to)) {
        const [a, b] = await Promise.all([readFile(from, "utf8").catch(() => ""), readFile(to, "utf8").catch(() => "")]);
        conflict = hash(a) !== hash(b);
      }
      moves.push({ from, to: conflict ? `${to}.new` : to, conflict });
    }
  }

  if (!moves.length) {
    log.info(".hocus has no personas/memory/_potions to migrate");
  }
  for (const m of moves) {
    if (dryRun || !apply) {
      log.planned(path.relative(repoRoot, m.from), path.relative(GLOBAL_HOCUS_DIR, m.to) + (m.conflict ? " (conflict: .new sidecar)" : ""));
    }
  }

  if (dryRun || !apply) {
    log.warn("dry run — re-run with --apply (and the user's approval for this repo) to move files");
    return;
  }

  for (const m of moves) {
    await ensureDir(path.dirname(m.to));
    await copy(m.from, m.to, { overwrite: false });
    log.ok(`moved ${path.relative(repoRoot, m.from)} → ${path.relative(GLOBAL_HOCUS_DIR, m.to)}${m.conflict ? " (kept existing, sidecar written)" : ""}`);
  }
  const configFile = PROJECT_CONFIG_FILE(repoRoot);
  const existing = await readJson(configFile).catch(() => ({}));
  await writeJson(configFile, { ...existing, ...PROJECT_POINTER_CONFIG }, { spaces: 2 });
  log.ok(`wrote pointer ${path.relative(repoRoot, configFile)} — repo state now lives in ${GLOBAL_HOCUS_DIR}`);
}
