import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { existsSync, readFileSync, mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { buildInitPrompt, loadCastNamingPrompt } from "../src/commands/init.js";
import { BUNDLED_PROMPTS_DIR, PROJECT_CAST_PROMPT_FILE } from "../src/utils/paths.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("bundled cast-naming prompt template ships with the package", () => {
  const template = path.join(BUNDLED_PROMPTS_DIR, "cast-naming.md");
  assert.ok(existsSync(template), "expected src/templates/prompts/cast-naming.md to exist");
  const text = readFileSync(template, "utf8");
  assert.match(text, /\{\{cast\}\}/, "template should carry a {{cast}} placeholder");
  assert.match(text, /name instructions/i, "template should instruct the agent to create the cast's name instructions");
});

test("buildInitPrompt embeds a custom cast naming prompt when provided", () => {
  const prompt = buildInitPrompt("valley", false, false, "CUSTOM CAST NAMING STEP");
  assert.ok(prompt.includes("CUSTOM CAST NAMING STEP"));
  const fallback = buildInitPrompt("valley");
  assert.ok(fallback.includes("Silicon Valley"), "default fallback keeps the valley naming text");
});

test("loadCastNamingPrompt prefers the project copy and fills placeholders", async () => {
  const repo = mkdtempSync(path.join(tmpdir(), "hocus-cast-prompt-"));
  mkdirSync(path.join(repo, ".hocus"), { recursive: true });
  writeFileSync(PROJECT_CAST_PROMPT_FILE(repo), "project override for {{cast}} / {{castLabel}}", "utf8");
  const loaded = await loadCastNamingPrompt(repo, "wizard");
  assert.equal(loaded, "project override for wizard / Wizards (Merlin, Roger Bacon, Zoroaster...)");

  const emptyRepo = mkdtempSync(path.join(tmpdir(), "hocus-cast-prompt-empty-"));
  const bundled = await loadCastNamingPrompt(emptyRepo, "valley");
  assert.ok(bundled.includes("valley"), "bundled template gets the cast id filled in");
  assert.ok(!bundled.includes("{{cast}}"), "no placeholders left after filling");
});
