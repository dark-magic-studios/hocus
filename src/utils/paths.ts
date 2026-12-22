import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Walks up from `startDir` until it finds a directory containing
 * package.json. Deliberately not relative-path math: tsup bundles this
 * whole module graph into a single dist/cli.js, which collapses the
 * directory depth this file actually lives at relative to the package
 * root. Running from source via tsx does NOT bundle, so the same relative
 * offset would be wrong in one of the two modes no matter which constant
 * depth you pick. Searching for package.json works in both.
 */
function findPackageRoot(startDir: string): string {
  let dir = startDir;
  while (true) {
    if (existsSync(path.join(dir, "package.json"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) {
      throw new Error(`Could not locate hocus's package root above ${startDir}`);
    }
    dir = parent;
  }
}

export const PACKAGE_ROOT = findPackageRoot(path.dirname(fileURLToPath(import.meta.url)));

export const BUNDLED_PERSONAS_DIR = path.join(PACKAGE_ROOT, "src", "personas");
export const BUNDLED_SKILLS_DIR = path.join(PACKAGE_ROOT, "src", "templates", "skills");
export const BUNDLED_RULES_DIR = path.join(PACKAGE_ROOT, "src", "templates", "rules");
export const BUNDLED_SPELLS_DIR = path.join(PACKAGE_ROOT, "src", "templates", "spells");

export const PROJECT_PERSONAS_DIR = (repoRoot: string) => path.join(repoRoot, ".hocus", "personas");
export const PROJECT_SOULS_DIR = (repoRoot: string) => path.join(repoRoot, ".hocus", "souls");
export const PROJECT_CASTS_DIR = (repoRoot: string) => path.join(repoRoot, ".hocus", "casts");
export const PROJECT_CONFIG_FILE = (repoRoot: string) => path.join(repoRoot, ".hocus", "config.json");
export const PROJECT_POTIONS_DIR = (repoRoot: string) => path.join(repoRoot, ".hocus", "_potions");
export const PROJECT_SPELLS_DIR = (repoRoot: string) => path.join(repoRoot, ".hocus", "_spells");
export const PROJECT_SKILLS_DIR = (repoRoot: string) => path.join(repoRoot, ".agents", "skills");
export const PROJECT_RULES_DIR = (repoRoot: string) => path.join(repoRoot, ".agents", "rules");
export const PROJECT_PLUGINS_DIR = (repoRoot: string) => path.join(repoRoot, ".agents", "plugins");
export const PROJECT_LEDGER_FILE = (repoRoot: string) => path.join(repoRoot, ".hocus", "ledger.jsonl");
export const PROJECT_MCP_CONFIG_FILE = (repoRoot: string) => path.join(repoRoot, ".agents", "mcp_config.json");

/**
 * Global meta-harness working directory (meta-harness pivot, approved
 * 2026-12-08): ~/.hocus is the user-level store shared across projects and
 * is itself a git repo. Per-project <repo>/.hocus shrinks to a pointer file;
 * compiled provider output stays in the repo.
 */
// Overridable via HOCUS_GLOBAL_DIR (tests, power users); defaults to ~/.hocus.
export const GLOBAL_HOCUS_DIR = process.env.HOCUS_GLOBAL_DIR
  ? path.resolve(process.env.HOCUS_GLOBAL_DIR)
  : path.join(os.homedir(), ".hocus");
export const GLOBAL_PERSONAS_DIR = path.join(GLOBAL_HOCUS_DIR, "personas");
export const GLOBAL_CASTS_DIR = path.join(GLOBAL_HOCUS_DIR, "casts");
export const GLOBAL_CONFIG_FILE = path.join(GLOBAL_HOCUS_DIR, "config.json");
export const GLOBAL_MEMORY_DIR = path.join(GLOBAL_HOCUS_DIR, "memory");
export const GLOBAL_POTIONS_DIR = path.join(GLOBAL_HOCUS_DIR, "_potions");
export const GLOBAL_SPELLS_DIR = path.join(GLOBAL_HOCUS_DIR, "_spells");
export const GLOBAL_LEDGER_FILE = path.join(GLOBAL_HOCUS_DIR, "ledger.jsonl");

/** Per-project slot inside the global store: profile + persona overrides. */
export const globalProjectDir = (projectName: string) => path.join(GLOBAL_HOCUS_DIR, "projects", projectName);
export const GLOBAL_PROJECT_PROFILE_FILE = (projectName: string) =>
  path.join(globalProjectDir(projectName), "profile.json");
export const globalProjectPersonasDir = (projectName: string) =>
  path.join(globalProjectDir(projectName), "personas");

/** Pointer left in a migrated repo so tooling still finds .hocus. */
export const PROJECT_POINTER_CONFIG = { global: true } as const;
