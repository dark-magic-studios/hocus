# Global ~/.hocus — the meta-harness working directory

Approved pivot (2026-12-08): hocus moves from per-project `.hocus` state to a single user-level working directory, `~/.hocus`, shared across all projects. The directory is itself a git repo so souls, memory, and potions are versioned.

## Layout

```
~/.hocus/
├── config.json              ← default cast, providers, preferences
├── personas/                ← global souls; created/tweaked once, apply everywhere
├── casts/                   ← custom casts
├── memory/
│   ├── global/              ← facts that span projects
│   ├── personas/<slug>/     ← per-agent memory, cross-project
│   └── projects/<name>/     ← per-project memory
├── projects/<name>/
│   ├── profile.json         ← scanner profile (stack, gate commands, conventions)
│   └── personas/            ← project overrides (same slug, only differing fields)
├── _potions/                ← battle plans
└── ledger.jsonl             ← cross-project token ledger

<repo>/                      ← keeps only derived output:
  .claude/agents/, .codex/agents/, …   ← compiled provider files (never hand-edited)
  AGENTS.md                             ← pointer to the harness
  .hocus/config.json                    ← after migration: { "global": true } pointer
```

## Resolution order (the core rule)

For any agent in any project:

**global persona** (`~/.hocus/personas/<slug>.soul.md`) **< project override** (`~/.hocus/projects/<name>/personas/<slug>.soul.md` or legacy `<repo>/.hocus/personas`) **< compiled provider file**.

The global soul provides identity (`character`, `role`); an override with the same slug wins only for the fields it actually sets. Compiled files are always derived. `hocus persona list` shows which layer won per agent. Until a repo is migrated, resolution falls back to the legacy per-project directory, so existing installs keep working.

## Commands

| Command | What it does |
|---|---|
| `hocus migrate-global [--apply]` | Move per-project `.hocus/{personas,memory,_potions}` into `~/.hocus`. Dry-run by default; `--apply` never overwrites (conflicts land as `<file>.new`) and leaves a pointer config. Per-repo user approval required before any move. |
| `hocus scan [-n name] [--dry-run]` | Scan the repo into `~/.hocus/projects/<name>/profile.json` (stack, test/build/lint/typecheck commands, commit style, Linear workspace, existing agent configs); prints the diff against the stored profile. |
| `hocus persona new <slug> [--role r] [--cast c]` | Create a global soul derived from a bundled role persona, transformed to the global cast. |
| `hocus persona tweak <slug> --project <name>` | Write a project override (extra triggers / voice note) — field-level, not a copied soul. |
| `hocus persona list` | Resolved cast for the repo with the winning layer per agent. |
| `hocus memory remember\|recall\|revise\|forget` | Agent memory in `~/.hocus/memory` with scopes `global`, `personas/<slug>`, `projects/<name>`. DMS-512 mechanics: content-hash version token (stale edits rejected), path-traversal guard, 64 KB per-file cap. Recall is grep over markdown in v1. |

`hocus cast` and `hocus sync` now compile/dashboard from the resolved set (global + overrides), not just the repo-local directory. The TUI deck reads personas, potions, and the ledger from `~/.hocus` first (legacy per-project paths as fallback), and the status header shows the winning layer per agent (`global`, `global+project-override`, or legacy `project`).

## `hocus init` is global-first

`hocus init` bootstraps the global store on first use (`ensureGlobalStore` in `src/utils/global.ts`): it creates `~/.hocus`, runs `git init` there so souls/memory are versioned, writes `~/.hocus/config.json` with the default cast (an existing cast is never overwritten), and seeds the bundled personas into `~/.hocus/personas/` (cast-transformed, missing files only). It then registers the repo with `hocus scan` (`~/.hocus/projects/<name>/profile.json`) and marks the repo's `.hocus/config.json` with `{ "global": true }` — a pointer, not a copy of state. Everything is idempotent and dry-run aware. The store root can be overridden with the `HOCUS_GLOBAL_DIR` environment variable (used by the test suite).

## Memory and context-mode by default

- The bundled `memory` workspace rule (`src/templates/rules/memory.md`, installed with the other rules) tells every agent to keep cross-project user preferences in the `global` memory scope and repo-specific facts in `projects/<name>` via the `hocus memory` commands.
- The `context-mode` MCP server (`npx -y context-mode`) now ships in the default MCP server set (`AGY_MCP_SERVERS_CONFIG` in `src/utils/plugin.ts`), so every scaffolded provider — Claude Code, Cursor, Antigravity, and the `.agents/mcp_config.json` source of truth — gets it by default. User-defined servers still win on merge.

## Notes

- Single-user assumption: one home directory, one cast.
- All 7 compile targets stay until the Cursor-reads-`.claude/agents` overlap is verified.
- The four earlier potions (bootstrap, interop, ticket-PR, memory-store) are cancelled; memory survives here as Phase 4.
