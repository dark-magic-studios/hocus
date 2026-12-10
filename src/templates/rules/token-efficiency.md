---
trigger: always_on
description: Guidelines for token optimization and RTK shell command proxying.
---

# Token Efficiency & RTK Guidelines

Context windows are finite resources. Use optimized tools to reduce token spend and maintain concise agent context.

## 1. RTK (Rust Token Killer) Command Proxying

Whenever executing terminal commands that may generate verbose outputs, prefix with `rtk` if installed:

```bash
rtk git status
rtk cargo test
rtk pnpm test
rtk ls src/
rtk grep "pattern" src/
```

- RTK strips boilerplate formatting, excessive whitespace, and repetitive stack traces, saving 60-90% of tokens before command output enters the context window.
- Meta commands available: `rtk gain` (check savings), `rtk discover` (find missed opportunities).

## 2. Progressive Disclosure for Skills

- Keep all `SKILL.md` documents lean (under 500 lines).
- Offload specialized checklists, large schema payloads, or detailed reference tables into `references/` or `rules/` subdirectories so they are only loaded when explicitly referenced.
