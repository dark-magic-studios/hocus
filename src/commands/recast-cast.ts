import path from "node:path";
import fsExtra from "fs-extra";
const { writeFile } = fsExtra;
import { migrateProjectCast } from "../utils/cast-migrate.js";
import { buildCastNamingPrompt } from "../utils/cast-prompt.js";
import {
  createCustomCast,
  customCastExists,
  customCastPath,
  deleteCustomCast,
  describeProjectCast,
  isBuiltinCast,
  listAvailableCasts,
  loadCustomCast,
  readProjectCastId,
} from "../utils/cast-registry.js";
import { normalizeCast } from "../utils/cast.js";
import { log } from "../utils/log.js";

export interface RecastOptions {
  repoRoot: string;
  castName: string;
  dryRun?: boolean;
  create?: boolean;
  label?: string;
  delete?: boolean;
  list?: boolean;
  /** With --create (or on an existing custom cast), also write an agent prompt for generating the names. String value = theme. */
  prompt?: string | boolean;
}

async function writeCastNamingPrompt(repoRoot: string, castId: string, theme?: string): Promise<string> {
  const prompt = await buildCastNamingPrompt({ castId, theme });
  const promptFile = customCastPath(repoRoot, castId).replace(/\.json$/, ".prompt.md");
  await writeFile(promptFile, prompt, "utf8");
  return path.relative(repoRoot, promptFile);
}

export async function runRecast(opts: RecastOptions): Promise<void> {
  if (opts.list) {
    const casts = await listAvailableCasts(opts.repoRoot);
    const active = await readProjectCastId(opts.repoRoot);
    for (const c of casts) {
      const marker = c.id === active ? " (active)" : "";
      log.info(`${c.id}${marker} — ${c.label}${c.builtin ? "" : " [custom]"}`);
    }
    return;
  }

  if (opts.delete) {
    await deleteCustomCast(opts.repoRoot, opts.castName);
    const active = await readProjectCastId(opts.repoRoot);
    if (active === opts.castName) {
      await migrateProjectCast(opts.repoRoot, "wizard", { dryRun: opts.dryRun });
    }
    log.ok(`deleted custom cast "${opts.castName}"`);
    return;
  }

  if (opts.create) {
    const config = await createCustomCast(opts.repoRoot, opts.castName, opts.label);
    log.ok(`created custom cast "${opts.castName}" at .hocus/casts/${opts.castName}.json`);
    if (opts.prompt !== undefined) {
      const theme = typeof opts.prompt === "string" ? opts.prompt : undefined;
      const promptFile = await writeCastNamingPrompt(opts.repoRoot, opts.castName, theme);
      log.ok(`wrote agent prompt to ${promptFile}`);
      log.info(`paste that prompt into any agent you like — it returns the cast JSON; save it as .hocus/casts/${opts.castName}.json, then run: hocus recast ${opts.castName}`);
    } else {
      log.info(`edit persona names in ${config.label} before running: hocus recast ${opts.castName}`);
      log.info(`or generate them with an agent: hocus recast ${opts.castName} --create --prompt [theme]`);
    }
    return;
  }

  if (opts.prompt !== undefined) {
    const castId = normalizeCast(opts.castName) ?? opts.castName;
    if (isBuiltinCast(castId)) throw new Error(`built-in cast "${castId}" needs no naming prompt — use --create with a custom cast id`);
    if (!(await customCastExists(opts.repoRoot, castId))) {
      throw new Error(`unknown cast "${opts.castName}" — create it first: hocus recast ${opts.castName} --create --prompt`);
    }
    const theme = typeof opts.prompt === "string" ? opts.prompt : undefined;
    const promptFile = await writeCastNamingPrompt(opts.repoRoot, castId, theme);
    log.ok(`wrote agent prompt to ${promptFile} — paste it into any agent; save the returned JSON as .hocus/casts/${castId}.json, then run: hocus recast ${castId}`);
    return;
  }

  const normalized = normalizeCast(opts.castName);
  const castId = normalized ?? opts.castName;
  if (!normalized && !(await customCastExists(opts.repoRoot, castId))) {
    throw new Error(
      `unknown cast "${opts.castName}". Use valley, wizard, or create a custom cast:\n` +
        `  hocus recast --create my-cast\n` +
        `See docs/custom-casts.md for the JSON schema.`,
    );
  }
  const custom = isBuiltinCast(castId) ? undefined : await loadCustomCast(opts.repoRoot, castId);
  await migrateProjectCast(opts.repoRoot, castId, { dryRun: opts.dryRun });
  log.info(`cast is now "${castId}" (${describeProjectCast(castId, custom)})`);
  log.info("re-run `hocus cast` to recompile agents for the new names");
}
