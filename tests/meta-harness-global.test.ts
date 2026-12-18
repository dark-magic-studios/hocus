import "./global-dir-setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import os from "node:os";
import { mkdtempSync, rmSync, existsSync, readFileSync } from "node:fs";
import { mergeSoul, listResolvedSouls, resolveSoul } from "../src/utils/resolve.js";
import { createMemoryStore, scopeDir, MemoryError, MAX_MEMORY_FILE_BYTES } from "../src/memory/store.js";
import { buildProjectProfile } from "../src/scanners/detect-stack.js";
import { runMigrateGlobal } from "../src/commands/migrate.js";
import { ensureGlobalStore } from "../src/utils/global.js";
import { getHocusStatus } from "../src/utils/status.js";
import { GLOBAL_HOCUS_DIR, GLOBAL_PERSONAS_DIR, GLOBAL_CONFIG_FILE } from "../src/utils/paths.js";
import { AGY_MCP_SERVERS_CONFIG, MCP_SERVERS_CONFIG } from "../src/utils/plugin.js";
import type { SoulFile } from "../src/schema/soul.js";

const tmp = () => mkdtempSync(path.join(os.tmpdir(), "hocus-test-"));

const baseSoul = (overrides: Partial<SoulFile> = {}): SoulFile => ({
  character: "jared",
  display_name: "Jared",
  role: "orchestrator",
  voice: "organized",
  glyph: "(x)",
  triggers: ["battle plan"],
  sourcePath: "/global/jared.soul.md",
  body: "global body",
  ...overrides,
});

test("mergeSoul: override wins for set fields, base keeps identity and unset fields", () => {
  const merged = mergeSoul(
    baseSoul(),
    baseSoul({ voice: "dry wit", triggers: ["delegation"], body: "", sourcePath: "/override/jared.soul.md" }),
  );
  assert.equal(merged.character, "jared");
  assert.equal(merged.role, "orchestrator");
  assert.equal(merged.voice, "dry wit");
  assert.deepEqual(merged.triggers, ["delegation"]);
  assert.equal(merged.body, "global body", "empty override body must not clobber the base body");
  assert.equal(merged.sourcePath, "/override/jared.soul.md");
});

test("mergeSoul: scalar fields set by the override win, undefined fields fall back", () => {
  const merged = mergeSoul(baseSoul(), baseSoul({ model: "opus", tools: ["bash"] }));
  assert.equal(merged.model, "opus");
  assert.deepEqual(merged.tools, ["bash"]);
});

test("listResolvedSouls falls back to the legacy per-project dir when no global store exists", async () => {
  const root = tmp();
  try {
    const dir = path.join(root, ".hocus", "personas");
    const { mkdirSync, writeFileSync } = await import("node:fs");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      path.join(dir, "jared.soul.md"),
      [
        "---",
        "character: jared",
        "display_name: Jared",
        "role: orchestrator",
        "voice: organized",
        "glyph: \"(x)\"",
        "---",
        "legacy body",
      ].join("\n"),
    );
    const souls = await listResolvedSouls(root, "fixture");
    assert.equal(souls.length, 1);
    assert.equal(souls[0]!.layers[0], "project");
    assert.equal(souls[0]!.body, "legacy body");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("memory store: remember/recall/revise/forget with version token", async () => {
  const root = tmp();
  try {
    const store = createMemoryStore(root);
    const entry = await store.remember("global", { id: "decision-1", title: "Use pnpm", body: "we use pnpm everywhere" });
    assert.match(entry.version, /^[0-9a-f]{16}$/);

    const recalled = await store.recall("global", "pnpm");
    assert.equal(recalled.length, 1);
    assert.equal(recalled[0]!.id, "decision-1");

    await assert.rejects(
      () => store.revise("global", "decision-1", "stale edit", "deadbeefdeadbeef"),
      (err: unknown) => err instanceof MemoryError && /stale edit rejected/.test((err as Error).message),
    );

    const revised = await store.revise("global", "decision-1", "we use pnpm everywhere, v10", entry.version);
    assert.notEqual(revised.version, entry.version);

    await store.forget("global", "decision-1");
    assert.equal((await store.recall("global")).length, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("memory store: persona and project scopes resolve under the root", async () => {
  const root = tmp();
  try {
    const store = createMemoryStore(root);
    await store.remember("personas/jared", { id: "seq-note", title: "Sequencing", body: "plans before code" });
    await store.remember("projects/hocus", { id: "gate", title: "Gate", body: "pnpm typecheck && pnpm test" });
    assert.equal((await store.recall("personas/jared")).length, 1);
    assert.equal((await store.recall("projects/hocus")).length, 1);
    assert.equal((await store.recall()).length, 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("memory store: traversal guard and size cap", async () => {
  const root = tmp();
  try {
    assert.throws(() => scopeDir(root, "../etc"), MemoryError);
    assert.throws(() => scopeDir(root, "global/../../etc"), MemoryError);
    const store = createMemoryStore(root);
    await assert.rejects(
      () => store.remember("global", { id: "big", title: "Big", body: "x".repeat(MAX_MEMORY_FILE_BYTES + 1) }),
      MemoryError,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("buildProjectProfile: one profile with stack, commands, conventions, agent configs", async () => {
  const root = tmp();
  try {
    const { mkdirSync, writeFileSync } = await import("node:fs");
    writeFileSync(
      path.join(root, "package.json"),
      JSON.stringify({
        name: "fixture",
        scripts: { test: "node --test", build: "tsup", typecheck: "tsc --noEmit" },
        devDependencies: { typescript: "^5.6.0", next: "^15.0.0" },
      }),
    );
    writeFileSync(path.join(root, "pnpm-lock.yaml"), "");
    writeFileSync(path.join(root, ".commitlintrc.json"), "{}");
    writeFileSync(path.join(root, "README.md"), "see https://linear.app/david-morais for tickets");
    mkdirSync(path.join(root, ".claude", "agents"), { recursive: true });
    const profile = await buildProjectProfile(root, "fixture");
    assert.equal(profile.name, "fixture");
    assert.ok(profile.stack.languages.includes("typescript"));
    assert.ok(profile.stack.frameworks.includes("Next.js"));
    assert.equal(profile.stack.packageManager, "pnpm");
    assert.equal(profile.commands.test, "pnpm run test");
    assert.equal(profile.commands.typecheck, "pnpm run typecheck");
    assert.equal(profile.conventions.commitStyle, "conventional");
    assert.equal(profile.linearWorkspace, "david-morais");
    assert.deepEqual(profile.existingAgentConfigs, ["claude-code"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("runMigrateGlobal: no-op when the repo has no per-project .hocus", async () => {
  const root = tmp();
  try {
    await runMigrateGlobal({ repoRoot: root, dryRun: true });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("ensureGlobalStore: creates the git-versioned global store and seeds personas idempotently", async () => {
  const root = tmp();
  try {
    await ensureGlobalStore({ cast: "valley", root });
    assert.ok(existsSync(path.join(root, ".git")), "global store is a git repo");
    assert.equal(JSON.parse(readFileSync(path.join(root, "config.json"), "utf8")).cast, "valley");
    assert.ok(existsSync(path.join(root, "personas", "jared.soul.md")), "bundled personas seeded into the global store");

    // Idempotent: a second run keeps the existing cast and never overwrites.
    const before = readFileSync(path.join(root, "config.json"), "utf8");
    await ensureGlobalStore({ cast: "wizard", root });
    assert.equal(readFileSync(path.join(root, "config.json"), "utf8"), before, "existing global cast is never overwritten");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("resolveSoul: global layer + project override merge, layer order reported", async () => {
  // Uses the process-level temp global dir (see global-dir-setup.ts); runs
  // after the legacy-fallback test, which needs an empty global store.
  const { mkdirSync, writeFileSync } = await import("node:fs");
  const globalDir = path.join(GLOBAL_HOCUS_DIR, "personas");
  const overrideDir = path.join(GLOBAL_HOCUS_DIR, "projects", "fixture", "personas");
  mkdirSync(globalDir, { recursive: true });
  mkdirSync(overrideDir, { recursive: true });
  writeFileSync(
    path.join(globalDir, "jared.soul.md"),
    ["---", "character: jared", "display_name: Jared", "role: orchestrator", "voice: organized", "glyph: \"(x)\"", "---", "global body"].join("\n"),
  );
  writeFileSync(
    path.join(overrideDir, "jared.soul.md"),
    ["---", "character: jared", "display_name: Jared", "role: orchestrator", "voice: dry wit", "glyph: \"(x)\"", "---", ""].join("\n"),
  );
  const soul = await resolveSoul("jared", path.join(GLOBAL_HOCUS_DIR, "repo"), "fixture");
  assert.ok(soul);
  assert.equal(soul!.voice, "dry wit", "override field wins");
  assert.equal(soul!.body, "global body", "empty override body falls back to global");
  assert.deepEqual(soul!.layers, ["global", "project-override"]);
});

test("context-mode MCP server ships by default in every provider MCP config", () => {
  assert.deepEqual(AGY_MCP_SERVERS_CONFIG["context-mode"], { command: "npx", args: ["-y", "context-mode"] });
  assert.deepEqual(MCP_SERVERS_CONFIG["context-mode"], { command: "npx", args: ["-y", "context-mode"], type: "stdio" });
});

test("getHocusStatus resolves agents from the global store and exposes the winning layer", async () => {
  // The global store already holds jared (global + project-override) from the
  // resolveSoul test above; status must report the resolved layers.
  const status = await getHocusStatus(path.join(GLOBAL_HOCUS_DIR, "fixture"));
  assert.equal(status.installed, true);
  assert.equal(status.agentCount, 1);
  const jared = status.agents.find((a) => a.id === "jared");
  assert.ok(jared);
  assert.deepEqual(jared!.layers, ["global", "project-override"]);
});
