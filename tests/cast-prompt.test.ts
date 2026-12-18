import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildCastNamingPrompt, collectCastRoles } from "../src/utils/cast-prompt.js";
import { CAST_MAP } from "../src/utils/cast.js";
import { runRecast } from "../src/commands/recast-cast.js";

test("collectCastRoles covers every canonical valley slug from the bundled souls", async () => {
  const roles = await collectCastRoles();
  assert.equal(roles.length, 13);
  const slugs = roles.map((r) => r.valleySlug).sort();
  assert.deepEqual(slugs, Object.keys(CAST_MAP).sort());
  for (const r of roles) assert.ok(r.role && r.voice, `role ${r.valleySlug} has role + voice`);
});

test("buildCastNamingPrompt embeds cast id, all roles, schema, and theme", async () => {
  const prompt = await buildCastNamingPrompt({ castId: "cyberpunk", theme: "cyberpunk" });
  assert.match(prompt, /\.hocus\/casts\/cyberpunk\.json/);
  assert.match(prompt, /\*\*cyberpunk\*\* theme/);
  for (const slug of Object.keys(CAST_MAP)) assert.ok(prompt.includes(`| ${slug} |`), `prompt lists ${slug}`);
  for (const field of ["label", "character", "display_name", "personas"]) {
    assert.ok(prompt.includes(field), `prompt documents ${field}`);
  }
  assert.match(prompt, /hocus recast cyberpunk/);
});

test("buildCastNamingPrompt without theme lets the agent pick one", async () => {
  const prompt = await buildCastNamingPrompt({ castId: "mine" });
  assert.match(prompt, /Invent a single coherent theme/);
  assert.ok(!prompt.includes("**mine** theme"));
});

test("recast --create --prompt writes the agent prompt next to the cast JSON", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hocus-castprompt-"));
  try {
    await runRecast({ repoRoot: dir, castName: "space-pirates", create: true, prompt: "space pirates" });
    const jsonFile = path.join(dir, ".hocus", "casts", "space-pirates.json");
    const promptFile = path.join(dir, ".hocus", "casts", "space-pirates.prompt.md");
    assert.ok(fs.existsSync(jsonFile));
    assert.ok(fs.existsSync(promptFile));
    const prompt = fs.readFileSync(promptFile, "utf8");
    assert.match(prompt, /space-pirates\.json/);
    assert.match(prompt, /\*\*space pirates\*\* theme/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("recast --prompt on an existing custom cast regenerates the prompt file", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hocus-castprompt-"));
  try {
    await runRecast({ repoRoot: dir, castName: "norse", create: true });
    const promptFile = path.join(dir, ".hocus", "casts", "norse.prompt.md");
    assert.ok(!fs.existsSync(promptFile));
    await runRecast({ repoRoot: dir, castName: "norse", prompt: true });
    assert.ok(fs.existsSync(promptFile));
    assert.match(fs.readFileSync(promptFile, "utf8"), /norse\.json/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
