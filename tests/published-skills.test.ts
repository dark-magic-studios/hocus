import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import matter from "gray-matter";
import { CAST_MAP, BASE_AGENT_TO_VALLEY } from "../src/utils/cast.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILLS_DIR = path.join(__dirname, "..", "skills");
const BUNDLED_SKILLS_DIR = path.join(__dirname, "..", "src", "templates", "skills");

const ALLOWED_FRONTMATTER_KEYS = new Set([
  "name",
  "description",
  "license",
  "allowed-tools",
  "metadata",
  "compatibility",
]);

const NAME_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Cast names that must never appear in a published skill's discovery metadata.
const CAST_NAMES = [
  ...Object.keys(CAST_MAP),
  ...Object.values(BASE_AGENT_TO_VALLEY),
  ...Object.values(CAST_MAP).flatMap((c) => [
    c.valleyDisplay.toLowerCase(),
    c.wizardDisplay.toLowerCase(),
    c.wizardSlug,
  ]),
];

function publishedSkillDirs(): string[] {
  return readdirSync(SKILLS_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
}

test("skills/ ships a non-empty curated set", () => {
  const dirs = publishedSkillDirs();
  assert.ok(dirs.length >= 5, `expected at least 5 published skills, got ${dirs.length}`);
});

test("every published skill is a valid Agent Skill (npx skills format)", () => {
  for (const dir of publishedSkillDirs()) {
    const skillFile = path.join(SKILLS_DIR, dir, "SKILL.md");
    assert.ok(existsSync(skillFile), `${dir}: missing SKILL.md`);

    const raw = readFileSync(skillFile, "utf8");
    assert.ok(raw.startsWith("---"), `${dir}: frontmatter must start at byte 0`);

    const parsed = matter(raw);
    const keys = Object.keys(parsed.data);
    for (const key of keys) {
      assert.ok(ALLOWED_FRONTMATTER_KEYS.has(key), `${dir}: unexpected frontmatter key "${key}"`);
    }

    const { name, description, license } = parsed.data;
    assert.equal(name, dir, `${dir}: frontmatter name "${name}" must match directory name`);
    assert.match(name, NAME_PATTERN, `${dir}: name "${name}" must be lowercase hyphenated`);
    assert.ok(name.length <= 64, `${dir}: name exceeds 64 chars`);
    assert.equal(typeof description, "string", `${dir}: description required`);
    assert.ok(description.length >= 1 && description.length <= 1024, `${dir}: description must be 1-1024 chars`);
    assert.equal(license, "MIT", `${dir}: published skills must declare license: MIT`);
  }
});

test("no published skill carries a cast/persona name in its discovery metadata", () => {
  for (const dir of publishedSkillDirs()) {
    const parsed = matter(readFileSync(path.join(SKILLS_DIR, dir, "SKILL.md"), "utf8"));
    const haystack = `${parsed.data.name}\n${parsed.data.description}`.toLowerCase();
    for (const castName of CAST_NAMES) {
      assert.ok(!haystack.includes(castName), `${dir}: cast name "${castName}" in name/description`);
    }
  }
});

test("every published skill stays in sync with its bundled source (outside frontmatter)", () => {
  for (const dir of publishedSkillDirs()) {
    const bundledFile = path.join(BUNDLED_SKILLS_DIR, dir, "SKILL.md");
    assert.ok(existsSync(bundledFile), `${dir}: no bundled source in src/templates/skills/${dir}`);

    const publishedBody = matter(readFileSync(path.join(SKILLS_DIR, dir, "SKILL.md"), "utf8")).content;
    const bundledBody = matter(readFileSync(bundledFile, "utf8")).content;
    assert.equal(publishedBody, bundledBody, `${dir}: body drifted from bundled source — re-copy it`);
  }
});

test("no published skill is persona-bound (cast-prefixed)", () => {
  const castPrefixes = [...Object.keys(CAST_MAP), ...Object.values(BASE_AGENT_TO_VALLEY)].map((c) =>
    c.replace(/-/g, ""),
  );
  for (const dir of publishedSkillDirs()) {
    const normalized = dir.replace(/-/g, "");
    for (const prefix of castPrefixes) {
      assert.ok(!normalized.startsWith(prefix), `persona-bound skill "${dir}" must not ship in skills/`);
    }
  }
});
