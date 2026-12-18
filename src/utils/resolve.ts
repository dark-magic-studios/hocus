import path from "node:path";
import fsExtra from "fs-extra";
const { pathExists, readdir, readJson } = fsExtra;
import {
  GLOBAL_CONFIG_FILE,
  GLOBAL_PERSONAS_DIR,
  PROJECT_PERSONAS_DIR,
  globalProjectPersonasDir,
} from "./paths.js";
import { parseSoulFile, type SoulFile } from "../schema/soul.js";

/**
 * Soul resolution across the meta-harness layers (approved pivot 2026-12-08):
 *
 *   global persona (~/.hocus/personas/<slug>.soul.md)
 *     < project override (<repo>/.hocus/personas or ~/.hocus/projects/<p>/personas, same slug)
 *     < compiled provider file (always derived, never hand-edited)
 *
 * The global soul provides the identity; a project override with the same
 * `character` slug overrides only the fields it sets. If no global store
 * exists, resolution falls back to the legacy per-project directory so
 * existing installs keep working until `hocus migrate-global` runs.
 */
export type SoulLayer = "global" | "project-override" | "project";

export interface ResolvedSoul extends SoulFile {
  /** Which layers contributed, in resolution order. */
  layers: SoulLayer[];
}

export interface SoulLayers {
  global?: SoulFile;
  override?: SoulFile;
  project?: SoulFile;
}

async function readSoulDir(dir: string): Promise<SoulFile[]> {
  const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith(".soul.md"));
  return files.map((f) => parseSoulFile(path.join(dir, f)));
}

/** Default cast recorded in ~/.hocus/config.json, if any. */
export async function readGlobalCast(): Promise<string | undefined> {
  const config = await readJson(GLOBAL_CONFIG_FILE).catch(() => null);
  return config && typeof config.cast === "string" ? config.cast : undefined;
}

async function findSoul(dir: string, slug: string): Promise<SoulFile | undefined> {
  const file = path.join(dir, `${slug}.soul.md`);
  if (!(await pathExists(file))) return undefined;
  return parseSoulFile(file);
}

/** All layers that define `slug` for this repo, without merging. */
export async function resolveSoulLayers(
  slug: string,
  repoRoot: string,
  projectName?: string,
): Promise<SoulLayers> {
  const name = projectName ?? path.basename(repoRoot);
  const layers: SoulLayers = {};
  layers.global = await findSoul(GLOBAL_PERSONAS_DIR, slug);
  if (layers.global) {
    const projectOverrideDir = globalProjectPersonasDir(name);
    layers.override =
      (await findSoul(projectOverrideDir, slug)) ?? (await findSoul(PROJECT_PERSONAS_DIR(repoRoot), slug));
  } else {
    // Legacy per-project install (not yet migrated): the project dir is the base layer.
    layers.project = await findSoul(PROJECT_PERSONAS_DIR(repoRoot), slug);
  }
  return layers;
}

/**
 * Field-level merge: the override wins for every field it actually sets
 * (non-empty body, non-empty triggers, defined scalar fields). Identity
 * fields it does not set (character, role) always come from the base.
 */
export function mergeSoul(base: SoulFile, override: SoulFile): SoulFile {
  return {
    ...base,
    ...Object.fromEntries(
      Object.entries(override).filter(([key, value]) => {
        if (key === "sourcePath" || key === "character" || key === "role") return false;
        if (key === "body") return typeof value === "string" && value.length > 0;
        if (key === "triggers") return Array.isArray(value) && value.length > 0;
        return value !== undefined && value !== null;
      }),
    ),
    character: base.character,
    role: base.role,
    sourcePath: override.sourcePath,
  } as SoulFile;
}

/** Resolve one slug to a single effective soul, or undefined if no layer has it. */
export async function resolveSoul(
  slug: string,
  repoRoot: string,
  projectName?: string,
): Promise<ResolvedSoul | undefined> {
  const layers = await resolveSoulLayers(slug, repoRoot, projectName);
  const base = layers.global ?? layers.project;
  if (!base) return undefined;
  const layersUsed: SoulLayer[] = [layers.global ? "global" : "project"];
  if (layers.global && layers.override) layersUsed.push("project-override");
  const soul = layers.global && layers.override ? mergeSoul(base, layers.override) : base;
  return { ...soul, layers: layersUsed };
}

/**
 * The effective cast for a repo: global souls merged with project overrides.
 * Falls back to the legacy per-project personas when no global store exists.
 */
export async function listResolvedSouls(repoRoot: string, projectName?: string): Promise<ResolvedSoul[]> {
  const name = projectName ?? path.basename(repoRoot);
  const globalSouls = await readSoulDir(GLOBAL_PERSONAS_DIR);
  if (!globalSouls.length) {
    const projectSouls = await readSoulDir(PROJECT_PERSONAS_DIR(repoRoot));
    return projectSouls.map((s) => ({ ...s, layers: ["project" as SoulLayer] }));
  }
  const overrideSouls = [
    ...(await readSoulDir(globalProjectPersonasDir(name))),
    ...(await readSoulDir(PROJECT_PERSONAS_DIR(repoRoot))),
  ];
  const bySlug = new Map<string, SoulFile>();
  for (const soul of overrideSouls) bySlug.set(soul.character, soul);
  return globalSouls.map((global) => {
    const override = bySlug.get(global.character);
    if (!override) return { ...global, layers: ["global" as SoulLayer] };
    return { ...mergeSoul(global, override), layers: ["global", "project-override"] as SoulLayer[] };
  });
}
