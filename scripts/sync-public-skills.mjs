// Regenerates the curated public skills/ directory (installable via `npx skills add`)
// from the bundled src/templates/skills/. The public copy gets `license` and `metadata`
// frontmatter added; the body is copied verbatim, so keep bundled skills free of
// repo-internal references if they are listed here.
//
// Usage:
//   node scripts/sync-public-skills.mjs          regenerate skills/
//   node scripts/sync-public-skills.mjs --check  exit 1 if skills/ is out of sync
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseFrontmatter } from "./validate-skills.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUNDLED_DIR = path.join(REPO_ROOT, "src", "templates", "skills");
const PUBLIC_DIR = path.join(REPO_ROOT, "skills");

// Curation rule (DMS-700 / DMS-701): only skills that are generic — no persona/cast
// names in name, description, or body, and no references to hocus-internal state
// (.hocus, _potions, _spells, dashboard, harness config). Persona-bound and
// harness-workflow skills stay bundled-only.
export const PUBLIC_SKILLS = [
  "atomic-commits",
  "deslopify",
  "expand-prompt",
  "graphify",
  "scry-tasks",
  "whismy-injector",
];

const PUBLIC_FIELDS = {
  license: "MIT",
  metadata: {
    author: "Dark Magic Studios",
    repository: "https://github.com/dark-magic-studios/hocus",
  },
};

function renderPublicSkill(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(\r?\n[\s\S]*)$/);
  if (!m) throw new Error("SKILL.md has no frontmatter block");
  const fields = parseFrontmatter(raw);
  if (!fields?.name || !fields?.description) throw new Error("SKILL.md missing name/description");
  const kept = Object.entries(fields).filter(([k]) => !["license", "metadata"].includes(k));
  const lines = kept.map(([k, v]) => `${k}: ${v}`);
  lines.push(`license: ${PUBLIC_FIELDS.license}`);
  lines.push("metadata:");
  for (const [k, v] of Object.entries(PUBLIC_FIELDS.metadata)) lines.push(`  ${k}: ${v}`);
  return `---\n${lines.join("\n")}\n---${m[2]}`;
}

function copySkill(name, targetRoot) {
  const src = path.join(BUNDLED_DIR, name);
  const dest = path.join(targetRoot, name);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === "SKILL.md") {
      fs.writeFileSync(path.join(dest, "SKILL.md"), renderPublicSkill(fs.readFileSync(path.join(src, entry.name), "utf8")));
    } else {
      fs.cpSync(path.join(src, entry.name), path.join(dest, entry.name), { recursive: true });
    }
  }
}

export function syncPublicSkills({ check = false } = {}) {
  const missing = PUBLIC_SKILLS.filter((n) => !fs.existsSync(path.join(BUNDLED_DIR, n, "SKILL.md")));
  if (missing.length) throw new Error(`curated skills missing from bundle: ${missing.join(", ")}`);

  if (check) {
    const drift = [];
    for (const name of PUBLIC_SKILLS) {
      const expected = renderPublicSkill(fs.readFileSync(path.join(BUNDLED_DIR, name, "SKILL.md"), "utf8"));
      const actualPath = path.join(PUBLIC_DIR, name, "SKILL.md");
      if (!fs.existsSync(actualPath) || fs.readFileSync(actualPath, "utf8") !== expected) drift.push(name);
    }
    if (drift.length) {
      console.error(`skills/ out of sync for: ${drift.join(", ")} — run \`node scripts/sync-public-skills.mjs\``);
      return false;
    }
    console.log(`skills/ in sync (${PUBLIC_SKILLS.length} public skills)`);
    return true;
  }

  fs.rmSync(PUBLIC_DIR, { recursive: true, force: true });
  for (const name of PUBLIC_SKILLS) copySkill(name, PUBLIC_DIR);
  console.log(`synced ${PUBLIC_SKILLS.length} public skills -> skills/: ${PUBLIC_SKILLS.join(", ")}`);
  return true;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const ok = syncPublicSkills({ check: process.argv.includes("--check") });
  if (!ok) process.exit(1);
}
