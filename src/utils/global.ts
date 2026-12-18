import path from "node:path";
import { spawnSync } from "node:child_process";
import fsExtra from "fs-extra";
const { ensureDir, pathExists, readdir, readFile, writeFile, readJson, writeJson } = fsExtra;
import { log } from "./log.js";
import { GLOBAL_HOCUS_DIR, BUNDLED_PERSONAS_DIR } from "./paths.js";
import { transformSoulForCast, getSoulFilenameForCast, type Cast } from "./cast.js";
import { resolveValleySlug } from "./cast-registry.js";

export interface EnsureGlobalOptions {
  cast: Cast;
  dryRun?: boolean;
  spawnFn?: typeof spawnSync;
  /** Store root; defaults to the global ~/.hocus dir (tests pass a temp dir). */
  root?: string;
}

/**
 * Meta-harness bootstrap (DMS-699): the global ~/.hocus working directory is
 * created on first use, turned into a git repo (so souls and memory are
 * versioned), given a config.json carrying the default cast, and seeded with
 * the bundled personas (cast-transformed) when missing. Idempotent — existing
 * user files are never overwritten.
 */
export async function ensureGlobalStore({ cast, dryRun = false, spawnFn = spawnSync, root = GLOBAL_HOCUS_DIR }: EnsureGlobalOptions): Promise<void> {
  const configFile = path.join(root, "config.json");
  const personasDir = path.join(root, "personas");

  if (dryRun) {
    log.planned(root, "global store root");
  } else {
    await ensureDir(root);
  }

  // The store is itself a git repo so user state is versioned.
  const gitDir = path.join(root, ".git");
  if (!(await pathExists(gitDir))) {
    if (dryRun) {
      log.planned(path.join(root, ".git"), "git init (global store is versioned)");
    } else {
      const res = spawnFn("git", ["init"], { cwd: root, stdio: "ignore" });
      if (res.status === 0) log.ok(`initialized git repo at ${root}`);
      else log.warn(`could not git init ${root} — continuing without versioning`);
    }
  }

  // Default cast in the global config; an existing cast is never overwritten.
  const existing = ((await readJson(configFile).catch(() => null)) ?? {}) as Record<string, unknown>;
  if (typeof existing.cast !== "string") {
    if (dryRun) {
      log.planned(configFile, `config.json (cast: ${cast})`);
    } else {
      await writeJson(configFile, { ...existing, cast }, { spaces: 2 });
      log.ok(`global store ready at ${root} (cast: ${cast})`);
    }
  } else {
    log.info(`global store at ${root} (cast: ${existing.cast})`);
  }

  // Seed the bundled personas into the global store, cast-transformed, missing files only.
  const personaFiles = (await readdir(BUNDLED_PERSONAS_DIR)).filter((f) => f.endsWith(".soul.md"));
  let seeded = 0;
  for (const file of personaFiles) {
    const baseSlug = path.basename(file, ".soul.md");
    const valleySlug = resolveValleySlug(baseSlug) ?? baseSlug;
    const dest = path.join(personasDir, getSoulFilenameForCast(valleySlug, cast));
    if (await pathExists(dest)) continue;
    if (dryRun) {
      log.planned(path.relative(root, dest));
    } else {
      const raw = await readFile(path.join(BUNDLED_PERSONAS_DIR, file), "utf8");
      await ensureDir(personasDir);
      await writeFile(dest, transformSoulForCast(raw, cast), "utf8");
    }
    seeded++;
  }
  if (seeded) log.ok(`seeded ${seeded} personas into ${personasDir} (${cast})`);
}
