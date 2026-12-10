import path from "node:path";
import matter from "gray-matter";
import fsExtra from "fs-extra";
const { readdir, readFile } = fsExtra;
import { BASE_AGENT_TO_VALLEY } from "./cast.js";
import { BUNDLED_PERSONAS_DIR } from "./paths.js";

export interface CastRole {
  /** Canonical Silicon Valley slug — the key used in custom cast JSON. */
  valleySlug: string;
  /** Role slug of the bundled soul (planner, reviewer, ...). */
  role: string;
  /** Short voice summary from the soul frontmatter. */
  voice: string;
}

/** Reads the bundled SOUL.md files and maps each role to its canonical valley slug. */
export async function collectCastRoles(): Promise<CastRole[]> {
  const files = (await readdir(BUNDLED_PERSONAS_DIR)).filter((f) => f.endsWith(".soul.md"));
  const roles: CastRole[] = [];
  for (const file of files) {
    const fm = matter(await readFile(path.join(BUNDLED_PERSONAS_DIR, file), "utf8")).data as Record<string, string>;
    const role = fm.role ?? file.replace(/\.soul\.md$/, "");
    const valleySlug = BASE_AGENT_TO_VALLEY[role];
    if (!valleySlug) continue;
    roles.push({ valleySlug, role, voice: fm.voice ?? "" });
  }
  return roles.sort((a, b) => a.valleySlug.localeCompare(b.valleySlug));
}

export interface CastNamingPromptOptions {
  /** Custom cast id the JSON will be saved as (`.hocus/casts/<castId>.json`). */
  castId: string;
  /** Optional theme the user picked (e.g. "cyberpunk", "pirates"). Free choice when omitted. */
  theme?: string;
  roles?: CastRole[];
}

/**
 * Builds the prompt handed to whichever agent the user selects to invent the
 * cast's names. The personas' SOULs stay Silicon Valley based — a cast only
 * renames them — so the agent's whole job is producing the custom cast JSON.
 */
export async function buildCastNamingPrompt(opts: CastNamingPromptOptions): Promise<string> {
  const roles = opts.roles ?? (await collectCastRoles());
  const themeLine = opts.theme
    ? `The user wants a **${opts.theme}** theme.`
    : `Invent a single coherent theme yourself (or ask the user for one).`;
  const table = roles
    .map((r) => `| ${r.valleySlug} | ${r.role} | ${r.voice.replace(/\|/g, "\\|")} |`)
    .join("\n");
  return `# Cast naming prompt — "${opts.castId}"

You are naming the cast for a hocus-generated agent team. The personas' SOUL.md
files stay Silicon Valley based; a cast only renames them. Your entire job is
to produce the custom cast JSON that hocus reads from \`.hocus/casts/${opts.castId}.json\`.

${themeLine}

## The team you are naming

| Valley slug (JSON key) | Role | Voice |
|---|---|---|
${table}

## Rules

1. Fill in **every** valley slug above — all ${roles.length} roles, no more, no fewer.
2. \`character\`: the slug used for soul filenames, agent ids, and skill prefixes — lowercase letters, numbers, hyphens only (e.g. \`neo\`, \`trinity\`, \`morpheus\`). Must be unique across the cast.
3. \`display_name\`: the human-readable name shown in prompts and the TUI (e.g. \`Neo\`, \`Trinity\`).
4. \`label\`: a short human-readable name for the cast (e.g. "Cyberpunk crew").
5. Keep the theme consistent — every name should clearly belong to it.

## Output

Reply with **only** a JSON code block, no other prose, in exactly this shape:

\`\`\`json
{
  "label": "Cyberpunk crew",
  "personas": {
    "richard": { "character": "neo", "display_name": "Neo" },
    "gilfoyle": { "character": "trinity", "display_name": "Trinity" }
  }
}
\`\`\`

(The example shows the shape only — invent your own names for all ${roles.length} roles.)

The user saves your JSON as \`.hocus/casts/${opts.castId}.json\` and runs \`hocus recast ${opts.castId}\` to apply it.
`;
}
