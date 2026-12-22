# Changelog

## [Unreleased]

### 🚀 Major Features
- **hocus-mcp server scaffold (DMS-511)**: new `hocus mcp` subcommand boots an MCP server over stdio built on `@modelcontextprotocol/sdk`. `src/mcp/registry.ts` holds plain tool/resource definitions (SDK-free, so DMS-515/516/519 handlers slot in without server changes), `src/mcp/server.ts` binds them to the SDK, and `src/mcp/project-root.ts` resolves the project root by walking up to `.hocus/` or a soul file, so the server works from any subfolder. Starts with a `ping` tool; all logs go to stderr, stdout is protocol only.

### ✨ Enhancements
- **Spell format spec for hocus-mcp (DMS-510)**: `docs/adr/0001-atomic-spell-format.md` + `docs/SPELL.md` define the atomic cast-command spell format the MCP server will serve. Spells keep their incantation/ward/curse types and gain optional `tags`, `persona`, `args` (with `required`/`default`), and a `command` shell template — all backward compatible, so every existing `_spells/` file parses unchanged. New `resolveSpellArgs`/`interpolateSpell` helpers in `src/schema/spell.ts` resolve `{{arg}}` placeholders, manifests now carry `tags`, and three validated examples live in `docs/spell-examples/`.

## [0.5.0] — 2026-12-21

### 🚀 Major Features
- **Global `~/.hocus` working directory (meta-harness pivot, DMS-699)**: hocus state moves from per-project `.hocus` to a single user-level, git-versioned `~/.hocus` shared across all projects — global personas, casts, memory, per-project scanner profiles, potions, and a token ledger. Repos keep only derived output (compiled provider files + a `{ "global": true }` pointer in `.hocus/config.json`). Resolution order: global persona < project override (same slug, only differing fields) < compiled file. New commands: `hocus migrate-global` (dry-run by default, `.new` conflict sidecars, never deletes or moves anything without `--apply` and explicit per-repo approval), `hocus scan` (writes `~/.hocus/projects/<name>/profile.json`), and `hocus persona new|tweak|list` for global souls and project overrides. `hocus init` is now global-first: it bootstraps `~/.hocus` (git repo, default cast, seeded personas), registers the project profile, and compiles from the resolved cast. `hocus cast`/`sync` resolve global + overrides, and the TUI deck plus the status header read the global store and show the winning layer per agent. `HOCUS_GLOBAL_DIR` overrides the store root (used by tests). See `docs/global-hocus.md`.
- **Global agent memory (DMS-512)**: new `hocus memory remember|recall|revise|forget` commands backed by `~/.hocus/memory` with three scopes — `global` (cross-project user preferences), `personas/<slug>` (per-agent, cross-project), and `projects/<name>`. Entries are git-friendly markdown with a content-hash `version` token so stale concurrent edits are rejected, a path-traversal guard, and a 64 KB per-file cap. A bundled `memory` workspace rule tells every agent to keep cross-project user preferences in the `global` scope.
- **`context-mode` MCP server ships by default**: `npx -y context-mode` is now part of the default MCP server set scaffolded into every provider (Claude Code, Cursor, Antigravity, and the `.agents/mcp_config.json` source of truth); user-defined servers still win on merge.

### ✨ Enhancements
- **Publishable skills for `npx skills`**: a curated `skills/` directory at the repo root now ships 13 cast-independent Agent Skills (valid SKILL.md frontmatter + `license: MIT`), installable via `npx skills add dark-magic-studios/hocus`. Persona-bound and cast-referencing skills stay bundled-only; `tests/published-skills.test.ts` enforces the format, the curation bar, and drift against the bundled sources.

### 🔧 Internal
- Removed stale standalone `scripts/absorb.ts` / `scripts/affix.ts` wrappers — use the `hocus absorb` / `hocus affix` commands instead.
- Fixed an invalid named ESM import of `writeFile` from `fs-extra` in `hocus sync` (crashed under `tsx`/native ESM).
- **Custom casts via an agent prompt**: `hocus recast <id> --create --prompt [theme]` now also writes `.hocus/casts/<id>.prompt.md` — a ready-made prompt (all 13 roles with their voices, JSON schema, naming rules) that the user can paste into any agent they select to generate the cast's name instructions. `hocus recast <id> --prompt` regenerates it for an existing cast, and the `hocus init` prompt mentions the option. New `src/utils/cast-prompt.ts` + tests in `tests/cast-prompt.test.ts`.

## [0.4.0] — 2026-09-23

### 🚀 Major Features
- **Interactive Installation Wizard**: We shipped a guided TUI for `hocus init` — pick your cast (Wizards vs. Silicon Valley), providers, plugin vs. solo layout, symlink vs. copy, and runner in one glorious flow. CLI flags still lock steps when you already know what you want. Onboarding went from README-diving to button-mashing.

### ✨ Enhancements
- **Commands finally documented**: We overhauled the README to cover `upgrade`, `recast`, and `absorb` — including upgrade's `.new` sidecar and manifest behaviour. No more tribal knowledge.
- **Node 22 baseline + 22/24 CI matrix**: We upgraded internal systems for cutting-edge performance and honesty — Ink 7 needs Node 22, so we stopped pretending 18/20 would work.

### 🐛 Bug Fixes
- **Soul validation surfaces real errors**: We eliminated the misleading "soul not found" for malformed souls. `hocus add` now throws the actual validation error when a candidate exists but fails checks.
- **Selected model is actually used**: We eliminated phantom model labels in TUI chat — `claude`, `agy`, and `copilot` now pass `--model` with verified IDs. `opencode` collapses to one honest `opencode run` entry.
- **Shell-injection hole in chat builtins**: We obliterated a command-injection failure mode (`/test foo; rm -rf ~` ran a second command). POSIX now spawns without a shell; Windows quotes every arg for cmd.exe.
- **Codex TOML output**: We eliminated invalid TOML for regexes, Windows paths, and trailing quotes. Backslashes, control chars, and quote runs are now escaped and round-trip via `tomllib`.
- **Upgrade stops eating your edits**: We rebuilt upgrade for the next generation — hashes in `.hocus/upgrade-manifest.json`, pristine files update, edited files are kept with the bundle beside them as `<file>.new` unless `--force`. Scope flags (`--no-personas` / `--no-skills`) actually work now.
- **Init stops nuking your MCP servers**: We eliminated config-wipe on re-init — `.cursor/mcp.json`, `.opencode/opencode.json`, and `.agents` MCP files are now merged (your entries win, idempotent). Also squashed a broken `context7` package (`@anthropic-ai/context7` → `@upstash/context7-mcp`) and migrated stale entries.
- **Invisible OpenCode agents**: We eliminated undiscovered agents after scaffolding by retiring the unsupported `mode: subagent` frontmatter.

### 🔧 Internal
- Retired generated `_spells/` from git (already gitignored, package-excluded, stays on disk).
- Bumped to 0.4.0.

### 💥 Breaking Changes
- We now require Node >=22 (was >=18). Ink 7 requires it — installs on 18/20 succeeded then crashed. Sorry for the disruption. CI now tests 22 + 24. Migrate: `nvm install 22` / upgrade your image.
