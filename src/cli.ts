#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { Command } from "commander";
import { runInit } from "./commands/init.js";
import { runCast } from "./commands/cast.js";
import { runMcp } from "./commands/mcp.js";
import { runAdd } from "./commands/add.js";
import { runSkillAdd } from "./commands/skill.js";
import { runSync } from "./commands/sync.js";
import { runUpgrade, resolveUpgradeScope } from "./commands/upgrade.js";
import { runAbsorb } from "./commands/absorb.js";
import { runAffix } from "./commands/affix.js";
import { runRecast } from "./commands/recast-cast.js";
import { runMigrateGlobal } from "./commands/migrate.js";
import { runScan } from "./commands/scan.js";
import { runPersonaNew, runPersonaTweak, runPersonaList } from "./commands/persona.js";
import { createMemoryStore } from "./memory/store.js";
import { launchTui } from "./tui/index.js";
import type { TargetId } from "./compilers/types.js";
import { log } from "./utils/log.js";
import { parseProviderList } from "./utils/harness.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const VERSION: string = JSON.parse(
  readFileSync(join(__dirname, "../package.json"), "utf-8")
).version;

const program = new Command();

program
  .name("hocus")
  .description("A multi-agent harness generator — one persona spec, tool-native outputs.")
  .version(VERSION)
  .option("--silent", "skip the boot animation when opening the command deck")
  .action(async (opts: { silent?: boolean }) => {
    await launchTui({ cwd: process.cwd(), version: VERSION, silent: opts.silent });
  });

program
  .command("init")
  .description("bootstrap the persona cast, main files, and agent harness into the current repo")
  .option("-n, --name <name>", "project name (defaults to the directory name)")
  .option("-a, --agent [agent]", "agent runner to spawn (e.g. claude, codex, opencode, agy, agent, copilot; default: claude)")
  .option("--claude", "use claude as the agent runner")
  .option("--codex", "use Codex as the agent runner")
  .option("--opencode", "use opencode as the agent runner")
  .option("--agy", "use agy (antigravity) as the agent runner")
  .option("--antigravity", "use agy (antigravity) as the agent runner")
  .option("--copilot", "use GitHub Copilot as the agent runner")
  .option("--no-copilot", "disable GitHub Copilot support (skips the interactive question)")
  .option("-m, --model <model>", "model for the spawned agent runner")
  .option(
    "-e, --effort <level>",
    "reasoning effort (Codex: config override; claude/agy: --effort; opencode: --variant; cursor: model[effort=…])",
  )
  .option("--cast <cast>", "naming convention: valley (Silicon Valley) or wizard (Merlin, etc.) — prompts interactively if omitted")
  .option("-p, --providers <list>", "comma-separated providers: claude-code,codex,opencode,cursor,antigravity,command-code,copilot (skips the wizard's provider step)")
  .option("--plugin", "install Claude Code / Cursor / Antigravity as one plugin bundle under .agents/plugins/<name>/")
  .option("--solo", "install Claude Code / Cursor / Antigravity files straight into .claude/, .cursor/, .agents/")
  .option("--symlinks", "keep .agents/ as the source of truth and symlink provider dirs to it")
  .option("--no-symlinks", "copy files into provider dirs instead of symlinking")
  .option("-y, --yes", "skip the wizard: use flags, then saved .hocus/config.json, then defaults")
  .option("--command-code", "enable Command Code (cmdc) support: compile subagents to .commandcode/agents/, mirror skills, bake in taste instructions")
  .option("--no-command-code", "disable Command Code support (skips the interactive question)")
  .option("--no-rules", "skip installing workspace rules into .agents/rules/")
  .option("--dry-run", "print planned file writes without touching the filesystem")
  .action(
    async (opts: {
      name?: string;
      agent?: string | boolean;
      claude?: boolean;
      codex?: boolean;
      opencode?: boolean;
      agy?: boolean;
      antigravity?: boolean;
      copilot?: boolean;
      model?: string;
      effort?: string;
      dryRun?: boolean;
      cast?: string;
      commandCode?: boolean;
      rules?: boolean;
      providers?: string;
      plugin?: boolean;
      solo?: boolean;
      symlinks?: boolean;
      yes?: boolean;
    }) => {
      if (opts.plugin && opts.solo) {
        throw new Error("--plugin and --solo are mutually exclusive");
      }
      let resolvedAgent: string | undefined;
      if (typeof opts.agent === "string" && opts.agent.trim()) {
        resolvedAgent = opts.agent.trim();
      } else if (opts.agent === true) {
        resolvedAgent = "agent";
      } else if (opts.codex) {
        resolvedAgent = "codex";
      } else if (opts.opencode) {
        resolvedAgent = "opencode";
      } else if (opts.agy || opts.antigravity) {
        resolvedAgent = "agy";
      } else if (opts.copilot) {
        resolvedAgent = "copilot";
      } else if (opts.claude) {
        resolvedAgent = "claude";
      }
      await runInit({
        repoRoot: process.cwd(),
        projectName: opts.name,
        agent: resolvedAgent,
        model: opts.model,
        effort: opts.effort,
        dryRun: opts.dryRun,
        cast: opts.cast,
        providers: opts.providers ? parseProviderList(opts.providers) : undefined,
        commandCode: opts.commandCode,
        copilot: opts.copilot,
        format: opts.plugin ? "plugin" : opts.solo ? "solo" : undefined,
        symlinks: opts.symlinks,
        rules: opts.rules,
        interactive: opts.yes ? false : undefined,
      });
    },
  );

program
  .command("cast")
  .description("scan the repo and (re)compile personas for every detected or specified target tool")
  .option("-n, --name <name>", "project name (defaults to the directory name)")
  .option("-t, --targets <list>", "comma-separated targets: claude-code,codex,opencode,cursor,antigravity,command-code,copilot")
  .option("--dry-run", "print planned file writes without touching the filesystem")
  .action(async (opts: { name?: string; targets?: string; dryRun?: boolean }) => {
    const targets = opts.targets
      ? (opts.targets.split(",").map((t) => t.trim()) as TargetId[])
      : undefined;
    await runCast({
      repoRoot: process.cwd(),
      projectName: opts.name,
      targets,
      dryRun: opts.dryRun,
    });
  });

program
  .command("mcp")
  .description("start the hocus MCP server over stdio (spells, potions, souls, memory, summon)")
  .action(async () => {
    await runMcp({ cwd: process.cwd(), version: VERSION });
  });

program
  .command("add")
  .description("add skills, agents, and/or rules to target provider(s) locally or globally")
  .option("-a, --agent <agent_id>", "ID or path of agent/persona to add")
  .option("-s, --skill <skill_id>", "ID or path of skill to add")
  .option("-r, --rule <rule_id>", "ID or path of rule to add (or 'all' for all template rules)")
  .option("-l, --local", "install in project repository (default)")
  .option("-g, --global", "install globally in home directory")
  .option("-p, --providers <providers>", "comma-separated list of providers: claude-code,codex,opencode,cursor,antigravity,command-code,copilot")
  .option("--from <path>", "custom path for skill or persona file/folder")
  .option("--dry-run", "print planned file writes without touching the filesystem")
  .action(
    async (opts: {
      agent?: string;
      skill?: string;
      rule?: string;
      local?: boolean;
      global?: boolean;
      providers?: string;
      from?: string;
      dryRun?: boolean;
    }) => {
      const providers = opts.providers
        ? (opts.providers.split(",").map((p) => p.trim()) as TargetId[])
        : undefined;
      await runAdd({
        repoRoot: process.cwd(),
        agent: opts.agent,
        skill: opts.skill,
        rule: opts.rule,
        local: opts.local,
        global: opts.global,
        providers,
        from: opts.from,
        dryRun: opts.dryRun,
      });
    },
  );

const skill = program.command("skill").description("manage skills");
skill
  .command("add <name>")
  .description("install a skill into .claude/skills/ and .agents/skills/")
  .option("--from <path>", "install from a local path instead of the bundled skills/")
  .action(async (name: string, opts: { from?: string }) => {
    await runSkillAdd({ repoRoot: process.cwd(), name, from: opts.from });
  });

program
  .command("sync")
  .description("regenerate dashboard.html from the current personas and _potions/ — no recompilation")
  .option("-n, --name <name>", "project name (defaults to the directory name)")
  .action(async (opts: { name?: string }) => {
    await runSync({ repoRoot: process.cwd(), projectName: opts.name });
  });

program
  .command("upgrade")
  .description("update personas and static skills to latest bundled versions")
  .option("--dry-run", "print planned file writes without touching the filesystem")
  .option("--force", "overwrite files even if they have local changes")
  .option("--cast <cast>", "override cast: valley or wizard (defaults to project's .hocus/config.json or inferred)")
  .option("--personas", "only update personas (default: both)")
  .option("--skills", "only update skills (default: both)")
  .option("--no-personas", "skip personas")
  .option("--no-skills", "skip skills")
  .action(async (opts: { dryRun?: boolean; force?: boolean; cast?: string }) => {
    // Commander folds --personas/--no-personas into one boolean, so scope is resolved from exact argv tokens.
    const scope = resolveUpgradeScope(process.argv.slice(2));
    await runUpgrade({
      repoRoot: process.cwd(),
      dryRun: opts.dryRun,
      force: opts.force,
      cast: opts.cast,
      personas: scope.personas,
      skills: scope.skills,
    });
  });

program
  .command("recast [castName]")
  .description("switch naming cast — renames personas, skills, and soul files (valley, wizard, or custom)")
  .option("--list", "list available casts")
  .option("--create", "create a new custom cast JSON template")
  .option("--delete", "delete a custom cast definition")
  .option("--label <label>", "human-readable label when creating a custom cast")
  .option("--prompt [theme]", "also write an agent prompt for generating the cast's names (.hocus/casts/<id>.prompt.md); optional value sets the theme")
  .option("--dry-run", "preview changes without modifying files")
  .action(async (castName: string | undefined, opts: { list?: boolean; create?: boolean; delete?: boolean; label?: string; prompt?: string | boolean; dryRun?: boolean }) => {
    if (opts.list) {
      await runRecast({ repoRoot: process.cwd(), castName: castName ?? "", list: true });
      return;
    }
    if (opts.create) {
      if (!castName) throw new Error("cast id required — e.g. hocus recast my-team --create");
      await runRecast({ repoRoot: process.cwd(), castName, create: true, label: opts.label, prompt: opts.prompt });
      return;
    }
    if (opts.delete) {
      if (!castName) throw new Error("cast id required — e.g. hocus recast my-team --delete");
      await runRecast({ repoRoot: process.cwd(), castName, delete: true, dryRun: opts.dryRun });
      return;
    }
    if (!castName) {
      await runRecast({ repoRoot: process.cwd(), castName: "", list: true });
      return;
    }
    await runRecast({ repoRoot: process.cwd(), castName, dryRun: opts.dryRun, prompt: opts.prompt });
  });

program
  .command("absorb [persona]")
  .description("remove a persona and migrate its dependent agents to a replacement persona")
  .option("-i, --into <replacement>", "replacement persona to migrate agents into")
  .option("--dry-run", "print planned changes without modifying files")
  .option("--no-remove", "keep the source persona file in .hocus/personas/ instead of removing it")
  .action(async (persona: string | undefined, opts: { into?: string; dryRun?: boolean; remove?: boolean }) => {
    await runAbsorb({
      repoRoot: process.cwd(),
      persona,
      into: opts.into,
      dryRun: opts.dryRun,
      remove: opts.remove !== false,
    });
  });

program
  .command("affix [agent] [soul]")
  .description("affix a soul persona (from .hocus/personas/) to an existing custom subagent")
  .option("-a, --agent <agent>", "agent id or path to affix")
  .option("-s, --soul <soul>", "soul persona to affix (character slug or name)")
  .option("--dry-run", "preview planned changes without modifying files")
  .action(
    async (
      agentArg: string | undefined,
      soulArg: string | undefined,
      opts: { agent?: string; soul?: string; dryRun?: boolean },
    ) => {
      await runAffix({
        repoRoot: process.cwd(),
        agent: opts.agent ?? agentArg,
        soul: opts.soul ?? soulArg,
        dryRun: opts.dryRun,
      });
    },
  );

program
  .command("migrate-global")
  .description("move per-project .hocus state into the global ~/.hocus working directory (dry-run unless --apply; never overwrites)")
  .option("--dry-run", "print the migration plan without touching the filesystem (default)")
  .option("--apply", "perform the move — requires the user's explicit approval for this repo")
  .action(async (opts: { dryRun?: boolean; apply?: boolean }) => {
    await runMigrateGlobal({ repoRoot: process.cwd(), dryRun: opts.dryRun, apply: opts.apply });
  });

program
  .command("scan")
  .description("scan the repo into the global project profile at ~/.hocus/projects/<name>/profile.json")
  .option("-n, --name <name>", "project name (defaults to the directory name)")
  .option("--dry-run", "print profile changes without writing")
  .action(async (opts: { name?: string; dryRun?: boolean }) => {
    await runScan({ repoRoot: process.cwd(), projectName: opts.name, dryRun: opts.dryRun });
  });

const persona = program.command("persona").description("manage global personas and per-project overrides");
persona
  .command("new <slug>")
  .description("create a global soul in ~/.hocus/personas, derived from a bundled role persona")
  .option("--role <role>", "bundled role persona to derive from (defaults to the slug)")
  .option("--cast <cast>", "naming cast for the new soul (defaults to the global config cast, else wizard)")
  .option("--dry-run", "print the planned file without writing")
  .action(async (slug: string, opts: { role?: string; cast?: string; dryRun?: boolean }) => {
    await runPersonaNew({ slug, role: opts.role, cast: opts.cast, dryRun: opts.dryRun });
  });
persona
  .command("tweak <slug>")
  .description("write a project-level override for a global soul (same slug, only the fields that differ)")
  .option("--project <name>", "project name the override applies to (required)", "")
  .option("--triggers <list>", "extra triggers to add, comma-separated")
  .option("--voice-note <note>", "extra voice note appended to the override")
  .option("--dry-run", "print the planned file without writing")
  .action(async (slug: string, opts: { project: string; triggers?: string; voiceNote?: string; dryRun?: boolean }) => {
    if (!opts.project) throw new Error("--project <name> is required");
    await runPersonaTweak({ slug, project: opts.project, triggers: opts.triggers, voiceNote: opts.voiceNote, dryRun: opts.dryRun });
  });
persona
  .command("list")
  .description("list the resolved cast for this repo with the winning layer per agent")
  .option("-n, --name <name>", "project name (defaults to the directory name)")
  .action(async (opts: { name?: string }) => {
    await runPersonaList({ repoRoot: process.cwd(), projectName: opts.name });
  });

const memory = program.command("memory").description("agent memory in the global ~/.hocus/memory store");
memory
  .command("remember <id>")
  .description("write a memory entry")
  .requiredOption("--scope <scope>", "global, personas/<slug>, or projects/<name>")
  .requiredOption("--title <title>", "entry title")
  .option("--content <text>", "entry body (or pipe via --file)")
  .option("--file <path>", "read the entry body from a file")
  .option("--tags <list>", "comma-separated tags")
  .option("--persona <slug>", "persona this memory belongs to")
  .action(async (id: string, opts: { scope: string; title: string; content?: string; file?: string; tags?: string; persona?: string }) => {
    const body = opts.content ?? (opts.file ? await (await import("node:fs/promises")).readFile(opts.file, "utf8") : "");
    const entry = await createMemoryStore().remember(opts.scope as never, {
      id, title: opts.title, body, tags: opts.tags?.split(",").map((t) => t.trim()).filter(Boolean), persona: opts.persona,
    });
    log.ok(`remembered ${entry.id} (version ${entry.version}) in ${entry.scope}`);
  });
memory
  .command("recall [query]")
  .description("list memory entries, optionally filtered by a substring")
  .option("--scope <scope>", "restrict to one scope")
  .action(async (query: string | undefined, opts: { scope?: string }) => {
    const entries = await createMemoryStore().recall(opts.scope as never, query);
    for (const e of entries) log.info(`${e.scope}/${e.id} — ${e.title} (v${e.version})`);
    if (!entries.length) log.info("no entries");
  });
memory
  .command("revise <id>")
  .description("replace an entry's body; rejected if the version token is stale")
  .requiredOption("--scope <scope>", "scope of the entry")
  .requiredOption("--version <version>", "version token from the last read (stale-edit guard)")
  .option("--content <text>", "new body (or --file)")
  .option("--file <path>", "read the new body from a file")
  .action(async (id: string, opts: { scope: string; version: string; content?: string; file?: string }) => {
    const body = opts.content ?? (opts.file ? await (await import("node:fs/promises")).readFile(opts.file, "utf8") : "");
    const entry = await createMemoryStore().revise(opts.scope as never, id, body, opts.version);
    log.ok(`revised ${entry.id} → version ${entry.version}`);
  });
memory
  .command("forget <id>")
  .description("delete a memory entry")
  .requiredOption("--scope <scope>", "scope of the entry")
  .action(async (id: string, opts: { scope: string }) => {
    await createMemoryStore().forget(opts.scope as never, id);
    log.ok(`forgot ${opts.scope}/${id}`);
  });

program
  .command("tui")
  .description("launch the command deck (alias for running `hocus` with no subcommand)")
  .option("--silent", "skip the boot animation")
  .action(async (opts: { silent?: boolean }) => {
    await launchTui({ cwd: process.cwd(), version: VERSION, silent: opts.silent });
  });

program.parseAsync(process.argv).catch((err: unknown) => {
  log.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
