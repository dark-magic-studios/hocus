import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateSkillsRoot } from "../scripts/validate-skills.mjs";
import { PUBLIC_SKILLS, syncPublicSkills } from "../scripts/sync-public-skills.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundledDir = path.join(repoRoot, "src", "templates", "skills");
const publicDir = path.join(repoRoot, "skills");

// Persona-bound prefixes that must never ship in the public skills/ directory.
const PERSONA_PREFIXES = [
  "bighead-", "dinesh-", "erlich-", "gavin-", "gilfoyle-", "jared-",
  "jianyang-", "laurie-", "peter-", "richard-", "russ-",
];

test("all bundled skills are Agent Skills spec compliant", () => {
  const results = validateSkillsRoot(bundledDir);
  assert.ok(results.size >= 34, `expected at least 34 bundled skills, got ${results.size}`);
  for (const [name, issues] of results) assert.deepEqual(issues, [], `${name}: ${issues.join("; ")}`);
});

test("public skills/ directory is in sync with the bundle", () => {
  assert.equal(syncPublicSkills({ check: true }), true, "run `node scripts/sync-public-skills.mjs`");
});

test("public skills are spec compliant and carry license + metadata", () => {
  const results = validateSkillsRoot(publicDir);
  assert.deepEqual([...results.keys()].sort(), [...PUBLIC_SKILLS].sort());
  for (const [name, issues] of results) assert.deepEqual(issues, [], `${name}: ${issues.join("; ")}`);
  for (const name of PUBLIC_SKILLS) {
    const raw = fs.readFileSync(path.join(publicDir, name, "SKILL.md"), "utf8");
    assert.match(raw, /^license: MIT$/m, `${name} missing license`);
    assert.match(raw, /^metadata:$/m, `${name} missing metadata`);
  }
});

test("no persona-bound or harness-internal skill ships publicly", () => {
  for (const name of PUBLIC_SKILLS) {
    for (const prefix of PERSONA_PREFIXES) assert.ok(!name.startsWith(prefix), `${name} is persona-bound`);
    const raw = fs.readFileSync(path.join(publicDir, name, "SKILL.md"), "utf8");
    assert.doesNotMatch(raw, /\.hocus|_potions|_spells|dashboard\.html/i, `${name} references harness internals`);
  }
});

test("graphify reference files ship alongside the public skill", () => {
  const refs = path.join(publicDir, "graphify", "references");
  assert.ok(fs.existsSync(path.join(refs, "extraction-spec.md")), "graphify references/ copied");
});
