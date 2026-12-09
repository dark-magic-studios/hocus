// Validates SKILL.md files against the Agent Skills spec (https://agentskills.io):
// required `name` (<=64 chars, lowercase letters/numbers/hyphens, no leading/trailing
// or consecutive hyphens, must match the directory name) and `description` (<=1024 chars).
// Usage: node scripts/validate-skills.mjs [skillsRoot]   (default: src/templates/skills)
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function parseFrontmatter(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return null;
  const fields = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (kv) fields[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, "");
  }
  return fields;
}

export function validateSkillDir(dir) {
  const issues = [];
  const skillFile = path.join(dir, "SKILL.md");
  if (!fs.existsSync(skillFile)) return ["missing SKILL.md"];
  const fields = parseFrontmatter(fs.readFileSync(skillFile, "utf8"));
  if (!fields) return ["missing or malformed frontmatter (--- block)"];
  const { name, description } = fields;
  if (!name) issues.push("missing required field: name");
  else {
    if (name.length > 64) issues.push(`name exceeds 64 chars (${name.length})`);
    if (!NAME_RE.test(name)) issues.push(`name must be lowercase letters/numbers/hyphens, no leading/trailing/consecutive hyphens: ${name}`);
    if (name !== path.basename(dir)) issues.push(`name "${name}" does not match directory "${path.basename(dir)}"`);
  }
  if (!description) issues.push("missing required field: description");
  else if (description.length > 1024) issues.push(`description exceeds 1024 chars (${description.length})`);
  return issues;
}

export function validateSkillsRoot(root) {
  const results = new Map();
  if (!fs.existsSync(root)) return results;
  for (const entry of fs.readdirSync(root).sort()) {
    if (entry.startsWith(".")) continue;
    const full = path.join(root, entry);
    if (!fs.statSync(full).isDirectory()) continue;
    results.set(entry, validateSkillDir(full));
  }
  return results;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const root = path.resolve(process.argv[2] ?? "src/templates/skills");
  const results = validateSkillsRoot(root);
  let failed = 0;
  for (const [name, issues] of results) {
    if (issues.length) {
      failed++;
      console.error(`${name}: ${issues.join("; ")}`);
    }
  }
  if (failed) {
    console.error(`\n${failed}/${results.size} skills invalid in ${root}`);
    process.exit(1);
  }
  console.log(`all ${results.size} skills valid in ${root}`);
}
