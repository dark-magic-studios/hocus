---
trigger: always
globs: ["**/*"]
description: Agent memory via the global ~/.hocus/memory store — use the `global` scope for cross-project user preferences and facts, `projects/<name>` for this repo, `personas/<slug>` for your own notes.
---

# Agent Memory (global `~/.hocus/memory`)

Hocus keeps agent memory in the user-level store at `~/.hocus/memory/` so it travels across projects. It is plain, git-friendly markdown — the same philosophy as SOUL.md.

## Scopes

```
~/.hocus/memory/
├── global/                 ← facts that span projects: user preferences, decisions, conventions
├── personas/<slug>/        ← per-agent notes, readable across projects
└── projects/<name>/        ← memory for one specific repo
```

**Rule of thumb: if it should be known by hocus agents in every project, it goes in `global`.** Things like "the user prefers pnpm", "PRs must pass typecheck", "never commit generated files" belong there. Repo-specific facts go in `projects/<name>`; your own plans and findings go in `personas/<your-slug>`.

## Commands

- `hocus memory remember <id> --scope <scope> --title <title> [--content <text> | --file <path>] [--tags a,b] [--persona <slug>]` — write an entry
- `hocus memory recall [query] [--scope <scope>]` — list or search entries
- `hocus memory revise <id> --scope <scope> --version <version> [--content <text> | --file <path>]` — replace an entry; the `version` token from your last read must match, so a stale concurrent edit is rejected instead of clobbering
- `hocus memory forget <id> --scope <scope>` — delete an entry

## Mechanics

- Each entry is a markdown file with frontmatter: `id`, `title`, `tags`, `scope`, `persona?`, `created`, `updated`, `version`.
- `version` is a content hash — pass the version you last read to `revise`; if someone else changed the entry since, the write is rejected and you re-read.
- Every write is path-traversal-guarded inside `~/.hocus/memory/` and capped at 64 KB per file.
- `~/.hocus` is a git repo, so memory is versioned — commit it like any other work.
