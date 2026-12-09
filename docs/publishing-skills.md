# Publishing hocus skills (`npx skills`)

Hocus ships two skill sets:

- **Bundled skills** in `src/templates/skills/` (34 total) — installed per project by
  `hocus init` / `hocus skill add`. This set includes persona-bound skills
  (`gilfoyle-pr-review`, `richard-draft-potion`, ...) and harness-workflow skills
  (`sync-harness-config`, `update-dashboard`, ...). They stay in the repo only.
- **Public skills** in the top-level `skills/` directory — a curated subset that anyone
  can install with the [skills](https://skills.sh) CLI:

  ```bash
  npx skills add dark-magic-studios/hocus            # all public skills
  npx skills add dark-magic-studios/hocus/graphify   # one skill
  ```

## First published set (6 skills)

`atomic-commits`, `deslopify`, `expand-prompt`, `graphify`, `scry-tasks`, `whismy-injector`.

## Curation rule (from DMS-700 / DMS-701)

A skill may ship publicly only if all of these hold:

1. No persona or cast name in the directory name, frontmatter, or body.
2. No references to hocus-internal state: `.hocus/`, `_potions/`, `_spells/`,
   `dashboard.html`, harness config files.
3. No private Dark Magic Studios crew details, personal memories, or internal process.
4. `SKILL.md` passes the Agent Skills spec validation (`pnpm skills:check`).

The curated list lives in `scripts/sync-public-skills.mjs` (`PUBLIC_SKILLS`).

## Keeping `skills/` in sync

`skills/` is generated — never edit it directly. After changing a bundled skill:

```bash
pnpm skills:sync    # regenerate skills/ (adds license + metadata frontmatter)
pnpm skills:check   # CI-style check: sync + spec validation of both directories
```

`tests/public-skills.test.ts` enforces all of this in the test suite.

## Release checklist

1. `pnpm skills:check` and full `pnpm test` pass.
2. Update the public set list above and the CHANGELOG (Unreleased section).
3. Commit on `main`, tag `skills-vX.Y.Z`.
4. Push branch + tag; the public repo `dark-magic-studios/hocus` serves `skills/` to
   `npx skills add` directly from git — no npm publish needed for this path.
5. Verify: `npx skills add dark-magic-studios/hocus --list` (or a dry-run install into a
   scratch project) shows the curated skills.
