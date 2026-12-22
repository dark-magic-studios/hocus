import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeEmptyRepo, cleanupRepo } from "./tui-fixtures.js";
import { readSpells, writeSpellsManifest, categorizeSpell, resolveSpellArgs, interpolateSpell, SpellArgSchema, IncantationFrontmatterSchema } from "../src/schema/spell.js";
import { installSpells } from "../src/commands/init.js";
import { PROJECT_SPELLS_DIR, PACKAGE_ROOT } from "../src/utils/paths.js";

test("readSpells returns empty array for non-existent or empty directory", async () => {
  const dir = makeEmptyRepo();
  try {
    const spells = await readSpells(path.join(dir, ".hocus", "_spells"));
    assert.deepEqual(spells, []);
  } finally {
    cleanupRepo(dir);
  }
});

test("readSpells parses incantations, wards, and curses with correct properties", async () => {
  const dir = makeEmptyRepo();
  const spellsDir = path.join(dir, ".hocus", "_spells");
  try {
    fs.mkdirSync(path.join(spellsDir, "incantations"), { recursive: true });
    fs.mkdirSync(path.join(spellsDir, "wards"), { recursive: true });
    fs.mkdirSync(path.join(spellsDir, "curses"), { recursive: true });

    fs.writeFileSync(
      path.join(spellsDir, "incantations", "commit-message.md"),
      ["---", "name: commit-message", "type: incantation", "description: Commit format", "---", "", "Format: {title}", ""].join("\n"),
    );

    fs.writeFileSync(
      path.join(spellsDir, "wards", "commit-on-done.md"),
      ["---", "name: commit-on-done", "type: ward", "trigger: after-task-complete", "calls: commit-message", "---", "", "Auto-commit body", ""].join("\n"),
    );

    fs.writeFileSync(
      path.join(spellsDir, "curses", "no-db-file-commits.md"),
      ["---", "name: no-db-file-commits", "type: curse", "severity: hard", "---", "", "Never commit db files", ""].join("\n"),
    );

    const spells = await readSpells(spellsDir);
    assert.equal(spells.length, 3);

    const incantation = spells.find((s) => s.type === "incantation");
    assert.ok(incantation);
    assert.equal(incantation.name, "commit-message");
    assert.equal(incantation.description, "Commit format");
    assert.equal(incantation.body, "Format: {title}");

    const ward = spells.find((s) => s.type === "ward");
    assert.ok(ward);
    assert.equal(ward.name, "commit-on-done");
    if (ward.type === "ward") {
      assert.equal(ward.trigger, "after-task-complete");
      assert.equal(ward.calls, "commit-message");
    }

    const curse = spells.find((s) => s.type === "curse");
    assert.ok(curse);
    assert.equal(curse.name, "no-db-file-commits");
    if (curse.type === "curse") {
      assert.equal(curse.severity, "hard");
    }
  } finally {
    cleanupRepo(dir);
  }
});

test("readSpells infers type from directory when frontmatter type is omitted", async () => {
  const dir = makeEmptyRepo();
  const spellsDir = path.join(dir, ".hocus", "_spells");
  try {
    fs.mkdirSync(path.join(spellsDir, "curses"), { recursive: true });
    fs.writeFileSync(
      path.join(spellsDir, "curses", "no-secrets.md"),
      ["---", "name: no-secrets", "severity: hard", "---", "", "Never commit .env files", ""].join("\n"),
    );

    const spells = await readSpells(spellsDir);
    assert.equal(spells.length, 1);
    assert.equal(spells[0]?.type, "curse");
    assert.equal(spells[0]?.name, "no-secrets");
  } finally {
    cleanupRepo(dir);
  }
});

test("readSpells skips malformed files without throwing", async () => {
  const dir = makeEmptyRepo();
  const spellsDir = path.join(dir, ".hocus", "_spells");
  try {
    fs.mkdirSync(spellsDir, { recursive: true });
    fs.writeFileSync(path.join(spellsDir, "broken.md"), "Not valid frontmatter: :::\n");

    const spells = await readSpells(spellsDir);
    assert.deepEqual(spells, []);
  } finally {
    cleanupRepo(dir);
  }
});

test("writeSpellsManifest generates valid manifest.json", async () => {
  const dir = makeEmptyRepo();
  const spellsDir = path.join(dir, ".hocus", "_spells");
  try {
    fs.mkdirSync(path.join(spellsDir, "incantations"), { recursive: true });
    fs.writeFileSync(
      path.join(spellsDir, "incantations", "test.md"),
      ["---", "name: test", "type: incantation", "description: Test template", "---", "", "Format: x", ""].join("\n"),
    );

    const manifestPath = await writeSpellsManifest(spellsDir);
    assert.ok(fs.existsSync(manifestPath));

    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    assert.equal(manifest.version, "1.0.0");
    assert.equal(manifest.spells.length, 1);
    assert.equal(manifest.spells[0].name, "test");
    assert.equal(manifest.spells[0].type, "incantation");
  } finally {
    cleanupRepo(dir);
  }
});

test("installSpells copies bundled starter spells and writes manifest.json", async () => {
  const dir = makeEmptyRepo();
  try {
    const installed = await installSpells(dir);
    assert.ok(installed >= 3);

    const spells = await readSpells(PROJECT_SPELLS_DIR(dir));
    assert.equal(installed, 20);
    assert.equal(spells.length, 20);
    assert.ok(spells.some((s) => s.name === "commit-message" && s.type === "incantation"));
    assert.ok(spells.some((s) => s.name === "pr-description" && s.type === "incantation"));
    assert.ok(spells.some((s) => s.name === "commit-on-done" && s.type === "ward"));
    assert.ok(spells.some((s) => s.name === "spellweaver" && s.type === "ward"));
    assert.ok(spells.some((s) => s.name === "pr-on-open" && s.type === "ward"));
    assert.ok(spells.some((s) => s.name === "no-db-file-commits" && s.type === "curse"));
    assert.ok(spells.some((s) => s.name === "no-secrets-or-env-commits" && s.type === "curse"));

    const manifestPath = path.join(PROJECT_SPELLS_DIR(dir), "manifest.json");
    assert.ok(fs.existsSync(manifestPath));
  } finally {
    cleanupRepo(dir);
  }
});

test("spellweaver skill is bundled and has valid instructions", async () => {
  const skillFile = path.join(process.cwd(), "src", "templates", "skills", "spellweaver", "SKILL.md");
  assert.ok(fs.existsSync(skillFile));
  const raw = fs.readFileSync(skillFile, "utf8");
  assert.match(raw, /name:\s*spellweaver/);
  assert.match(raw, /Automatic Spell Categorization/);
  assert.match(raw, /Emoji & Visual Formatting/);
  assert.match(raw, /Tone & Formality/);
  assert.match(raw, /Guardrail Severity/);
});

test("categorizeSpell automatically categorizes spells into incantations, wards, and curses", async () => {
  // Explicit type preserved
  assert.equal(categorizeSpell({ type: "incantation" }), "incantation");
  assert.equal(categorizeSpell({ type: "ward" }), "ward");
  assert.equal(categorizeSpell({ type: "curse" }), "curse");

  // Lifecycle triggers / hooks -> ward
  assert.equal(categorizeSpell({ trigger: "after-task-complete" }), "ward");
  assert.equal(categorizeSpell({ calls: "commit-message" }), "ward");
  assert.equal(categorizeSpell({ name: "on-pr-opened" }), "ward");
  assert.equal(categorizeSpell({ body: "Trigger: runs automatically when a task finishes" }), "ward");

  // Negative constraints / severity -> curse
  assert.equal(categorizeSpell({ severity: "hard" }), "curse");
  assert.equal(categorizeSpell({ name: "no-broken-code" }), "curse");
  assert.equal(categorizeSpell({ body: "Never commit database dump files" }), "curse");

  // Formats and templates -> incantation
  assert.equal(categorizeSpell({ name: "linear-ticket-format", body: "Format: {title}" }), "incantation");

  // Automatic categorization during readSpells for unclassified root files
  const dir = makeEmptyRepo();
  const spellsDir = path.join(dir, ".hocus", "_spells");
  try {
    fs.mkdirSync(spellsDir, { recursive: true });
    fs.writeFileSync(
      path.join(spellsDir, "no-secret-keys.md"),
      ["---", "name: no-secret-keys", "---", "", "Never push secret API keys", ""].join("\n"),
    );
    fs.writeFileSync(
      path.join(spellsDir, "auto-deploy.md"),
      ["---", "name: auto-deploy", "trigger: on-merge", "---", "", "Deploy on merge", ""].join("\n"),
    );
    fs.writeFileSync(
      path.join(spellsDir, "daily-standup.md"),
      ["---", "name: daily-standup", "---", "", "Format: {updates}", ""].join("\n"),
    );

    const spells = await readSpells(spellsDir);
    assert.equal(spells.length, 3);
    assert.ok(spells.some((s) => s.name === "no-secret-keys" && s.type === "curse"));
    assert.ok(spells.some((s) => s.name === "auto-deploy" && s.type === "ward"));
    assert.ok(spells.some((s) => s.name === "daily-standup" && s.type === "incantation"));
  } finally {
    cleanupRepo(dir);
  }
});

test("readSpells parses the optional castable fields and defaults them when absent (ADR-0001)", async () => {
  const dir = makeEmptyRepo();
  const spellsDir = path.join(dir, ".hocus", "_spells");
  try {
    fs.mkdirSync(spellsDir, { recursive: true });
    fs.writeFileSync(
      path.join(spellsDir, "rich.md"),
      [
        "---",
        "name: rich",
        "type: incantation",
        "description: Fully loaded spell",
        "persona: dinesh",
        "tags: [git, pr]",
        "args:",
        "  - name: ticket",
        "    required: true",
        "  - name: scope",
        "    default: core",
        "command: echo {{ticket}}",
        "---",
        "",
        "Body referencing {{ticket}} and {{scope}}.",
        "",
      ].join("\n"),
    );
    fs.writeFileSync(
      path.join(spellsDir, "bare.md"),
      ["---", "name: bare", "type: curse", "---", "", "Never do the thing", ""].join("\n"),
    );

    const spells = await readSpells(spellsDir);
    assert.equal(spells.length, 2);

    const rich = spells.find((s) => s.name === "rich");
    assert.ok(rich);
    assert.equal(rich.persona, "dinesh");
    assert.deepEqual(rich.tags, ["git", "pr"]);
    assert.equal(rich.command, "echo {{ticket}}");
    assert.equal(rich.args.length, 2);
    assert.equal(rich.args[0]?.name, "ticket");
    assert.equal(rich.args[0]?.required, true);
    assert.equal(rich.args[1]?.default, "core");
    assert.equal(rich.args[1]?.required, false);

    const bare = spells.find((s) => s.name === "bare");
    assert.ok(bare);
    assert.deepEqual(bare.tags, []);
    assert.deepEqual(bare.args, []);
    assert.equal(bare.persona, undefined);
    assert.equal(bare.command, undefined);
  } finally {
    cleanupRepo(dir);
  }
});

test("docs/spell-examples parse via readSpells and carry their declared fields", async () => {
  const examplesDir = path.join(PACKAGE_ROOT, "docs", "spell-examples");
  const spells = await readSpells(examplesDir);
  assert.equal(spells.length, 3);

  const review = spells.find((s) => s.name === "code-review-checklist");
  assert.ok(review);
  assert.equal(review.type, "incantation");
  assert.equal(review.persona, "gilfoyle");
  assert.deepEqual(review.tags, ["review", "quality"]);
  assert.ok(review.args.some((a) => a.name === "pr" && a.required));
  assert.ok(review.args.some((a) => a.name === "focus" && a.default === "correctness"));

  const ward = spells.find((s) => s.name === "verify-on-test-fail");
  assert.ok(ward);
  assert.equal(ward.type, "ward");
  assert.equal(ward.command, "npx tsx --test {{file}}");
  assert.ok(ward.args.some((a) => a.name === "file" && a.required));

  const curse = spells.find((s) => s.name === "no-secrets-in-logs");
  assert.ok(curse);
  assert.equal(curse.type, "curse");
  assert.deepEqual(curse.tags, ["security", "secrets"]);
  if (curse.type === "curse") {
    assert.equal(curse.severity, "hard");
  }
});

test("resolveSpellArgs applies defaults, rejects missing required args, ignores undeclared values", () => {
  const spell = {
    args: [
      { name: "ticket", required: true, description: undefined, default: undefined },
      { name: "scope", required: false, description: undefined, default: "core" },
    ],
  };

  assert.deepEqual(resolveSpellArgs(spell, { ticket: "DMS-510" }), { ticket: "DMS-510", scope: "core" });
  assert.deepEqual(resolveSpellArgs(spell, { ticket: "DMS-510", scope: "cli" }), { ticket: "DMS-510", scope: "cli" });
  // Undeclared provided values are ignored
  assert.deepEqual(resolveSpellArgs(spell, { ticket: "DMS-510", bogus: "x" }), { ticket: "DMS-510", scope: "core" });
  // Missing required arg throws a clear error
  assert.throws(() => resolveSpellArgs(spell, {}), /missing required spell args: ticket/);
  // A spell with no declared args resolves to an empty record
  assert.deepEqual(resolveSpellArgs({}, { anything: "goes" }), {});
});

test("interpolateSpell substitutes known placeholders and leaves unknown ones untouched", () => {
  assert.equal(
    interpolateSpell("Ref {{ticket}} in {{ scope }} — keep {{unknown}} as is", { ticket: "DMS-510", scope: "cli" }),
    "Ref DMS-510 in cli — keep {{unknown}} as is",
  );
  assert.equal(interpolateSpell("no placeholders", {}), "no placeholders");
  assert.equal(interpolateSpell("{{file}}", { file: "a.test.ts" }), "a.test.ts");
});

test("spell arg names must match the placeholder pattern [A-Za-z0-9_-]+", () => {
  // Names interpolateSpell can actually substitute are accepted
  assert.ok(SpellArgSchema.safeParse({ name: "ticket" }).success);
  assert.ok(SpellArgSchema.safeParse({ name: "file-path_2" }).success);
  // Names the substitution engine cannot honor are rejected (review finding 1)
  assert.equal(SpellArgSchema.safeParse({ name: "file path" }).success, false);
  assert.equal(SpellArgSchema.safeParse({ name: "" }).success, false);
  assert.equal(SpellArgSchema.safeParse({ name: "tick.et" }).success, false);
});

test("spell args reject required+default and duplicate names at parse time", () => {
  // required + default is silently self-contradictory (review nit 3)
  assert.equal(
    SpellArgSchema.safeParse({ name: "ticket", required: true, default: "DMS-1" }).success,
    false,
  );
  const spellWith = (args: unknown[]) => ({
    name: "s",
    type: "incantation",
    args,
  });
  // Duplicate arg names: last one used to win silently (review nit 4)
  assert.equal(
    IncantationFrontmatterSchema.safeParse(
      spellWith([
        { name: "ticket", required: true },
        { name: "ticket", default: "x" },
      ]),
    ).success,
    false,
  );
  assert.ok(
    IncantationFrontmatterSchema.safeParse(
      spellWith([
        { name: "ticket", required: true },
        { name: "scope", default: "core" },
      ]),
    ).success,
  );
});

test("resolveSpellArgs throws on duplicate names and treats empty string as missing", () => {
  // Direct callers bypass the schema, so the helper guards itself (review nit 4)
  assert.throws(
    () =>
      resolveSpellArgs(
        { args: [{ name: "ticket" }, { name: "ticket" }] },
        { ticket: "x" },
      ),
    /duplicate spell arg name: ticket/,
  );

  const spell = {
    args: [
      { name: "ticket", required: true, description: undefined, default: undefined },
      { name: "scope", required: false, description: undefined, default: "core" },
      { name: "note", required: false, description: undefined, default: undefined },
    ],
  };
  // '' cannot satisfy a required arg (review nit 7)
  assert.throws(() => resolveSpellArgs(spell, { ticket: "" }), /missing required spell args: ticket/);
  // '' falls back to the declared default
  assert.deepEqual(resolveSpellArgs(spell, { ticket: "DMS-510", scope: "" }), {
    ticket: "DMS-510",
    scope: "core",
  });
  // '' on an optional arg without default resolves to omitted
  assert.deepEqual(resolveSpellArgs(spell, { ticket: "DMS-510", note: "" }), {
    ticket: "DMS-510",
    scope: "core",
  });
});

test("writeSpellsManifest includes tags when present and omits them when empty", async () => {
  const dir = makeEmptyRepo();
  const spellsDir = path.join(dir, ".hocus", "_spells");
  try {
    fs.mkdirSync(spellsDir, { recursive: true });
    fs.writeFileSync(
      path.join(spellsDir, "tagged.md"),
      ["---", "name: tagged", "type: incantation", "tags: [git]", "---", "", "Body", ""].join("\n"),
    );
    fs.writeFileSync(
      path.join(spellsDir, "untagged.md"),
      ["---", "name: untagged", "type: incantation", "---", "", "Body", ""].join("\n"),
    );

    const manifestPath = await writeSpellsManifest(spellsDir);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const tagged = manifest.spells.find((s: { name: string }) => s.name === "tagged");
    const untagged = manifest.spells.find((s: { name: string }) => s.name === "untagged");
    assert.deepEqual(tagged.tags, ["git"]);
    assert.equal(untagged.tags, undefined);
  } finally {
    cleanupRepo(dir);
  }
});

