import path from "node:path";
import fsExtra from "fs-extra";
const { ensureDir, pathExists, readFile, writeFile } = fsExtra;
import { log } from "../utils/log.js";
import {
  BUNDLED_PERSONAS_DIR,
  GLOBAL_PERSONAS_DIR,
  globalProjectPersonasDir,
} from "../utils/paths.js";
import { parseSoulFile } from "../schema/soul.js";
import { transformSoulForCast, getSoulFilenameForCast, normalizeCast, type Cast } from "../utils/cast.js";
import { listResolvedSouls, readGlobalCast } from "../utils/resolve.js";

export interface PersonaNewOptions {
  slug: string;
  /** Bundled role persona to derive from (defaults to the slug itself). */
  role?: string;
  cast?: string;
  dryRun?: boolean;
}

export interface PersonaTweakOptions {
  slug: string;
  project: string;
  /** Extra triggers to add, comma-separated. */
  triggers?: string;
  /** Extra voice note appended to the override. */
  voiceNote?: string;
  dryRun?: boolean;
}

/**
 * `hocus persona new <slug>` — create a global soul in ~/.hocus/personas,
 * derived from a bundled role persona and transformed to the global cast.
 */
export async function runPersonaNew({ slug, role, cast, dryRun }: PersonaNewOptions): Promise<void> {
  const targetCast: Cast = normalizeCast(cast ?? (await readGlobalCast()) ?? "wizard") ?? "wizard";
  const baseSlug = role ?? slug;
  const baseFile = path.join(BUNDLED_PERSONAS_DIR, `${baseSlug}.soul.md`);
  if (!(await pathExists(baseFile))) {
    throw new Error(`no bundled persona for role "${baseSlug}" — pass --role <bundled-role>`);
  }
  const raw = await readFile(baseFile, "utf8");
  const transformed = transformSoulForCast(raw, targetCast);
  // Validate the transformed soul against the schema before writing.
  const { default: matter } = await import("gray-matter");
  const { SoulFrontmatterSchema } = await import("../schema/soul.js");
  const parsed = SoulFrontmatterSchema.safeParse(matter(transformed).data);
  if (!parsed.success) {
    throw new Error(`transformed soul failed schema validation: ${parsed.error.issues.map((i) => i.message).join("; ")}`);
  }
  const fileName = getSoulFilenameForCast(slug, targetCast);
  const dest = path.join(GLOBAL_PERSONAS_DIR, fileName);
  if (await pathExists(dest)) {
    throw new Error(`${dest} already exists — edit it directly or pick another slug`);
  }
  if (dryRun) {
    log.planned(path.relative(GLOBAL_PERSONAS_DIR, dest) || dest, `global persona (cast: ${targetCast})`);
    return;
  }
  await ensureDir(GLOBAL_PERSONAS_DIR);
  await writeFile(dest, transformed, "utf8");
  log.ok(`created global persona → ${dest}`);
}

/**
 * `hocus persona tweak <slug> --project <name>` — write a project-level
 * override for a global soul. The override keeps the same `character` slug
 * and states only what differs (extra triggers, a voice note); it never
 * copies the whole soul, so it can't drift.
 */
export async function runPersonaTweak({ slug, project, triggers, voiceNote, dryRun }: PersonaTweakOptions): Promise<void> {
  const globalFile = path.join(GLOBAL_PERSONAS_DIR, `${slug}.soul.md`);
  if (!(await pathExists(globalFile))) {
    throw new Error(`no global persona "${slug}" in ${GLOBAL_PERSONAS_DIR} — run \`hocus persona new ${slug}\` first`);
  }
  const base = parseSoulFile(globalFile);
  const extraTriggers = (triggers ?? "").split(",").map((t) => t.trim()).filter(Boolean);
  const frontmatter = [
    `character: ${base.character}`,
    `display_name: ${base.display_name}`,
    `role: ${base.role}`,
    `voice: ${[base.voice, voiceNote].filter(Boolean).join("; ")}`,
    `triggers: ${JSON.stringify([...base.triggers, ...extraTriggers])}`,
    `glyph: ${JSON.stringify(base.glyph)}`,
    "---",
  ].join("\n");
  const body = `Project override for ${project}. Only the fields above differ from the global soul; everything else resolves from ~/.hocus/personas/${slug}.soul.md.\n`;
  const destDir = globalProjectPersonasDir(project);
  const dest = path.join(destDir, `${slug}.soul.md`);
  if (dryRun) {
    log.planned(path.join("~/.hocus", "projects", project, "personas", `${slug}.soul.md`), "project override");
    return;
  }
  await ensureDir(destDir);
  await writeFile(dest, `${frontmatter}\n${body}`, "utf8");
  log.ok(`wrote project override → ${dest}`);
}

/** `hocus persona list` — the resolved cast for this repo, with the winning layer per agent. */
export async function runPersonaList({ repoRoot, projectName }: { repoRoot: string; projectName?: string }): Promise<void> {
  const souls = await listResolvedSouls(repoRoot, projectName);
  if (!souls.length) {
    log.warn("no personas resolved — create a global one with `hocus persona new <slug>` or run `hocus init`");
    return;
  }
  for (const s of souls) {
    log.info(`${s.character} (${s.role}) — layers: ${s.layers.join(" < ")}`);
  }
}
