# Hocus skills

A curated, publishable set of [Agent Skills](https://agentskills.io) (SKILL.md
format) bundled with [hocus](https://github.com/dark-magic-studios/hocus).

## Install

With the [skills CLI](https://github.com/vercel-labs/skills) (`npx skills`),
from this repository:

```bash
npx skills add dark-magic-studios/hocus            # all skills below
npx skills add dark-magic-studios/hocus@atomic-commits   # one skill
```

Or with hocus itself, into the global `~/.hocus` store so every project
inherits them:

```bash
hocus skill add atomic-commits
```

## What ships here

Only cast-independent skills are published. Each directory is a valid Agent
Skill: `SKILL.md` with `name` + `description` frontmatter (the directory name
must match `name`), plus `license: MIT`.

| Skill | What it does |
| --- | --- |
| `add-harness-mcp` | Register an MCP server in the harness config |
| `add-harness-provider` | Add an LLM provider to the harness config |
| `atomic-commits` | One logical change per commit, conventional messages |
| `deslopify` | Strip AI boilerplate and filler from code and docs |
| `expand-prompt` | Turn a vague request into a structured prompt |
| `graphify` | Build a queryable knowledge graph from any input |
| `project-update` | Keep TASKS.md / MEMORY.md / AGENTS.md current |
| `recruit-agent` | Scan a project and create tailored agent personas |
| `recruit-assessment` | Audit agent/skill config for gaps and redundancy |
| `recruit-skill` | Author new SKILL.md files to fill knowledge gaps |
| `spellweaver` | Audit and tailor repo spells to team conventions |
| `stack-survey` | Interrogate the tech stack before scaffolding agents |
| `whismy-injector` | Inject personality into dry technical content |

## Curation bar (DMS-700 / DMS-701)

- No persona-bound skill ships with a hardcoded cast name. The 16 cast-prefixed
  skills (`dinesh-pr-open`, `gilfoyle-pr-review`, ...) stay bundled in
  `src/templates/skills/` until they ship role-based.
- `harness-report`, `scry-tasks`, `sync-harness-config`, and `update-dashboard`
  are cast-independent in name but still contain example cast tables; they are
  bundled-only until those tables are genericized.
- Nothing with private crew details, personal memories, internal process, or
  private user facts ships.
- `tests/published-skills.test.ts` enforces the format rules and keeps each
  published skill byte-identical (outside frontmatter) to its bundled source.
