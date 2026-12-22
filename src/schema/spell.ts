import path from "node:path";
import matter from "gray-matter";
import fsExtra from "fs-extra";
const { readFile, pathExists, writeFile } = fsExtra;
import fg from "fast-glob";
import { z } from "zod";

export const SpellArgSchema = z
  .object({
    // Must match the {{arg-name}} placeholder pattern in interpolateSpell,
    // otherwise a declared arg can never be substituted (ADR-0001).
    name: z
      .string()
      .regex(/^[A-Za-z0-9_-]+$/, "arg name must match [A-Za-z0-9_-]+ so {{arg-name}} placeholders resolve"),
    description: z.string().optional(),
    required: z.boolean().default(false),
    default: z.string().optional(),
  })
  .refine((arg) => !(arg.required && arg.default !== undefined), {
    message: "arg cannot set both required and default",
  });

export type SpellArg = z.infer<typeof SpellArgSchema>;

/**
 * Optional fields every spell type may carry (ADR-0001, DMS-510). All are
 * optional so spell files written before this format parse unchanged.
 */
const CastableFields = {
  persona: z.string().min(1).optional(),
  tags: z.array(z.string()).default([]),
  args: z
    .array(SpellArgSchema)
    .default([])
    .superRefine((args, ctx) => {
      const seen = new Set<string>();
      for (const arg of args) {
        if (seen.has(arg.name)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `duplicate arg name: ${arg.name}`,
          });
        }
        seen.add(arg.name);
      }
    }),
  command: z.string().min(1).optional(),
};

export const IncantationFrontmatterSchema = z.object({
  name: z.string().min(1),
  type: z.literal("incantation"),
  description: z.string().optional(),
  ...CastableFields,
});

export const WardFrontmatterSchema = z.object({
  name: z.string().min(1),
  type: z.literal("ward"),
  trigger: z.string().min(1).default("after-task-complete"),
  calls: z.string().min(1).optional(),
  description: z.string().optional(),
  ...CastableFields,
});

export const CurseFrontmatterSchema = z.object({
  name: z.string().min(1),
  type: z.literal("curse"),
  severity: z.enum(["hard", "soft"]).default("hard"),
  description: z.string().optional(),
  ...CastableFields,
});

export const SpellFrontmatterSchema = z.discriminatedUnion("type", [
  IncantationFrontmatterSchema,
  WardFrontmatterSchema,
  CurseFrontmatterSchema,
]);

export type IncantationFrontmatter = z.infer<typeof IncantationFrontmatterSchema>;
export type WardFrontmatter = z.infer<typeof WardFrontmatterSchema>;
export type CurseFrontmatter = z.infer<typeof CurseFrontmatterSchema>;

export interface CategorizeSpellInput {
  name?: string;
  type?: string;
  trigger?: string;
  calls?: string;
  severity?: string;
  body?: string;
  [key: string]: unknown;
}

/**
 * Automatically categorizes a spell into 'incantation', 'ward', or 'curse'
 * based on its properties, naming patterns, and content semantics.
 */
export function categorizeSpell(input: CategorizeSpellInput): "incantation" | "ward" | "curse" {
  if (input.type === "incantation" || input.type === "ward" || input.type === "curse") {
    return input.type;
  }

  // Explicit lifecycle trigger or target call -> ward
  if (input.trigger || input.calls) {
    return "ward";
  }

  // Guardrail severity indicator -> curse
  if (input.severity === "hard" || input.severity === "soft") {
    return "curse";
  }

  const name = (input.name ?? "").toLowerCase();
  const body = (input.body ?? "").toLowerCase();

  // Negative constraint prefixes or keywords -> curse
  const cursePrefixes = ["no-", "never-", "dont-", "prevent-", "forbid-", "block-"];
  if (cursePrefixes.some((p) => name.startsWith(p))) {
    return "curse";
  }

  const curseKeywords = [
    "never commit", "never push", "do not", "must not", "forbidden",
    "strictly prohibited", "hard stop", "soft stop", "disallow", "guardrail",
    "catch block", "unauthorized", "block committing", "forbid",
  ];
  if (curseKeywords.some((k) => body.includes(k) || name.includes(k))) {
    return "curse";
  }

  // Lifecycle event prefixes or keywords -> ward
  const wardPrefixes = ["on-", "after-", "before-", "pre-", "post-"];
  if (wardPrefixes.some((p) => name.startsWith(p))) {
    return "ward";
  }

  const wardKeywords = [
    "trigger:", "after-task", "before-task", "on-pr", "on-test", "on-release",
    "lifecycle", "automated trigger", "auto-commit", "when a task", "hook",
  ];
  if (wardKeywords.some((k) => body.includes(k) || name.includes(k))) {
    return "ward";
  }

  // Default to incantation (templates, formats, schemas)
  return "incantation";
}

export type IncantationSpell = IncantationFrontmatter & {
  sourcePath: string;
  relPath: string;
  body: string;
};

export type WardSpell = WardFrontmatter & {
  sourcePath: string;
  relPath: string;
  body: string;
};

export type CurseSpell = CurseFrontmatter & {
  sourcePath: string;
  relPath: string;
  body: string;
};

export type Spell = IncantationSpell | WardSpell | CurseSpell;

/**
 * Lightweight index entry for manifest.json. Deliberately tags-only among
 * the castable fields: the manifest exists so listing and tag-filtering
 * never need to parse every spell file, while persona/args/command are
 * cast-time details that read_spell resolves by full parse (ADR-0001).
 */
export interface SpellsManifestEntry {
  name: string;
  type: "incantation" | "ward" | "curse";
  file: string;
  description?: string;
  trigger?: string;
  calls?: string;
  severity?: "hard" | "soft";
  tags?: string[];
}

export interface SpellsManifest {
  $schema: string;
  version: string;
  spells: SpellsManifestEntry[];
}

/**
 * Reads all *.md spell files in a _spells/ directory (including incantations/,
 * wards/, and curses/ subdirectories). Lenient parser: malformed files are
 * skipped rather than throwing.
 */
export async function readSpells(spellsDir: string): Promise<Spell[]> {
  if (!(await pathExists(spellsDir))) return [];

  const mdFiles = await fg("**/*.md", {
    cwd: spellsDir,
    onlyFiles: true,
  });

  const spells: Spell[] = [];

  for (const relPath of mdFiles) {
    const fullPath = path.join(spellsDir, relPath);
    try {
      const raw = await readFile(fullPath, "utf8");
      if (!raw.trim().startsWith("---")) {
        continue;
      }
      const { data, content } = matter(raw);

      // Infer type from directory if missing from frontmatter, or categorize automatically
      const dirName = path.dirname(relPath).toLowerCase();
      let inferredType = data.type;
      if (!inferredType) {
        if (dirName.includes("incantation")) inferredType = "incantation";
        else if (dirName.includes("ward")) inferredType = "ward";
        else if (dirName.includes("curse")) inferredType = "curse";
        else {
          inferredType = categorizeSpell({
            name: data.name ?? path.basename(relPath, ".md"),
            ...data,
            body: content,
          });
        }
      }

      const mergedData = {
        name: data.name ?? path.basename(relPath, ".md"),
        ...data,
        type: inferredType,
      };

      const result = SpellFrontmatterSchema.safeParse(mergedData);
      if (result.success) {
        spells.push({
          ...result.data,
          sourcePath: fullPath,
          relPath,
          body: content.trim(),
        } as Spell);
      }
    } catch {
      // Malformed spell files are ignored to preserve fault tolerance
    }
  }

  // Sort deterministically: incantations, then wards, then curses, then by name
  const order: Record<string, number> = { incantation: 0, ward: 1, curse: 2 };
  return spells.sort((a, b) => {
    const typeDiff = (order[a.type] ?? 99) - (order[b.type] ?? 99);
    if (typeDiff !== 0) return typeDiff;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Generates and writes _spells/manifest.json for fast indexing and agent discovery.
 */
export async function writeSpellsManifest(
  spellsDir: string,
  spellsInput?: Spell[],
): Promise<string> {
  const spells = spellsInput ?? (await readSpells(spellsDir));
  const manifestPath = path.join(spellsDir, "manifest.json");

  const entries: SpellsManifestEntry[] = spells.map((s) => {
    const base: SpellsManifestEntry = {
      name: s.name,
      type: s.type,
      file: s.relPath,
    };
    if (s.description) base.description = s.description;
    if (s.type === "ward") {
      base.trigger = s.trigger;
      if (s.calls) base.calls = s.calls;
    } else if (s.type === "curse") {
      base.severity = s.severity;
    }
    if (s.tags?.length) base.tags = s.tags;
    return base;
  });

  const manifest: SpellsManifest = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    version: "1.0.0",
    spells: entries,
  };

  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  return manifestPath;
}

export type SpellArgValues = Record<string, string>;

/**
 * Merges provided values over declared defaults and rejects missing required
 * args with a clear error. Undeclared provided values are ignored — declare
 * every arg you use (ADR-0001). Duplicate arg names throw, and an empty
 * string counts as missing: it cannot satisfy a required arg and a declared
 * default still applies.
 */
export function resolveSpellArgs(
  spell: { args?: SpellArg[] },
  provided: SpellArgValues = {},
): SpellArgValues {
  const resolved: SpellArgValues = {};
  const missing: string[] = [];
  const seen = new Set<string>();
  for (const arg of spell.args ?? []) {
    if (seen.has(arg.name)) {
      throw new Error(`duplicate spell arg name: ${arg.name}`);
    }
    seen.add(arg.name);
    const providedValue = provided[arg.name];
    const value = providedValue === undefined || providedValue === "" ? arg.default : providedValue;
    if (value === undefined || value === "") {
      if (arg.required) missing.push(arg.name);
      continue;
    }
    resolved[arg.name] = value;
  }
  if (missing.length) {
    throw new Error(`missing required spell args: ${missing.join(", ")}`);
  }
  return resolved;
}

/**
 * Substitutes {{arg-name}} placeholders with resolved values. Unknown
 * placeholders are left untouched — lenient on purpose, matching
 * readSpells' skip-don't-throw philosophy.
 */
export function interpolateSpell(text: string, values: SpellArgValues): string {
  return text.replace(/\{\{\s*([A-Za-z0-9_-]+)\s*\}\}/g, (match, name: string) => values[name] ?? match);
}
