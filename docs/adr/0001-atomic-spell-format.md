# ADR-0001: Atomic spell format for hocus-mcp

- Status: Proposed (accepted on merge)
- Ticket: DMS-510 (sub-issue of the DMS-509 hocus-mcp epic)
- Date: 2026-12-12

## Context 🤓

The DMS-509 epic puts one MCP server in front of everything Hocus knows:
spells, potions, souls, memory, and summoning. DMS-510 is the format
decision for the first of those — spells as **atomic, reusable `cast`
commands**, distinct from potions (multi-step recipes).

One premise in the ticket needs correcting before we build on it:

> "Where do spells live? (`_spells/` is free again since potions moved to `_potions/`)"

`_spells/` is **not free**. The planning-doc spells were renamed to potions
on 2026-09-08, but later that same day the incantation/ward/curse spell
convention (v0.2.1, "spellweaver") took over `.hocus/_spells/`,
`src/schema/spell.ts`, and the TUI Spells tab. `hocus init` installs starter
spells there, and `cast`/`sync`/`absorb` all read them. The convention doc
(`src/templates/rules/spells.md`) already calls spells "atomic, single-purpose
conventions — distinct from potions".

So the choice is not *where* to put a new kind of spell, but *how to evolve
the format that already lives there* so the MCP can serve it. Replacing the
incantation/ward/curse system would delete a live, installed feature; a
parallel directory would split the word "spell" across two concepts and make
`list_spells` ambiguous. This ADR evolves the existing format,
backward-compatibly.

## Decisions 🔒

### 1. Home

Spells live in `.hocus/_spells/` per project, and in `~/.hocus/_spells/` in
the global store (meta-harness pivot, DMS-699). Global resolution wiring
lands with the MCP read tools (DMS-515); the `GLOBAL_SPELLS_DIR` constant is
added now for symmetry with `GLOBAL_POTIONS_DIR`.

The `incantations/`, `wards/`, `curses/` subdirectories stay as optional
organization. The `type` frontmatter field remains the source of truth;
directory names are only a fallback hint, as today.

### 2. Frontmatter shape

Every spell keeps the existing discriminated `type`
(`incantation` | `ward` | `curse`) and gains four **optional** fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | string (slug) | required, as today |
| `description` | string | as today |
| `tags` | string[] | free-form labels; powers `list_spells(tag?)` (DMS-515) |
| `persona` | string (slug) | optional owning persona, e.g. `dinesh` |
| `args` | Arg[] | declared parameters, see below |
| `command` | string | optional shell command template |

`args` entries: `{ name, description?, required?, default? }`. Arg `name`
must match `[A-Za-z0-9_-]+` — the exact pattern `interpolateSpell`
substitutes — an arg cannot set both `required` and `default`, and names
must be unique within one spell. All three rules are enforced by the zod
schema at parse time and by `resolveSpellArgs` for direct callers.

Wards keep `trigger` + `calls`; curses keep `severity`. **All new fields are
optional, so every existing spell file parses unchanged — no migration, no
flag day.**

### 3. Body: prompt text, shell command, or both?

**Both, with the command lifted into frontmatter.** The markdown body is
always prompt text for the agent. The optional `command` frontmatter field
holds a shell command template. Keeping the command structured (not buried in
a fenced block) lets the MCP serve it without parsing markdown, and lets a
host decide whether to execute it, show it, or ignore it.

Both body and `command` may reference declared args as `{{arg-name}}`
placeholders. Substitution is done by `interpolateSpell()`; values come from
`resolveSpellArgs()`, which applies declared defaults and rejects missing
required args with a clear error. Unknown placeholders are left untouched
(lenient, matching `readSpells`' skip-don't-throw philosophy).

**Trust boundary for `command` + `{{arg}}`.** Interpolated output is data,
not an instruction to execute. No code in hocus executes a `command`
template — neither this PR nor the DMS-511 server runs one. The only party
that may execute an interpolated command is the host that surfaces
`read_spell` output (the MCP client, an agent, or a user at a shell), and
that host must:

- treat every `{{arg}}` value as untrusted input and never splice it into
  `sh -c` / `cmd /c` by string concatenation — pass it as a separate argv
  entry (e.g. `execFile`/`spawn` with an argument array) or apply rigorous
  platform shell quoting;
- require explicit user confirmation before executing, every time;
- refuse to run when a required arg is missing or a placeholder is left
  unresolved after substitution.

### 4. Can a potion reference spells by slug?

**Yes.** Potions MAY declare `spells: [slug, ...]` in frontmatter. This ADR
specs the reference; parsing and resolution land with the MCP read tools
(DMS-515), which is also where `read_potion` resolves the referenced spells.
Wards already reference incantations by name via `calls` — same mechanism,
one vocabulary.

### 5. How does the TUI spells tab list them?

Unchanged structurally: SpellsTab keeps grouping by type
(incantations / wards / curses), sorted by name, reading through the single
`readSpells` parser — no second parser anywhere (DMS-515 acceptance
criterion). Tags and arg count surface in the expanded row as a display
tweak when the MCP work lands; because the new fields are optional, the tab
works unchanged on day one.

## Consequences 🧾

- `list_spells(tag?)` / `read_spell(slug, args?)` (DMS-515) become thin
  wrappers over `readSpells` + `resolveSpellArgs` + `interpolateSpell` —
  all three exist as of this ADR's schema change.
- `writeSpellsManifest` now includes `tags` per entry when present, so
  manifest consumers can filter without parsing every file. The manifest
  entry is deliberately tags-only among the castable fields: it is a
  lightweight index, and `persona`/`args`/`command` are cast-time details
  that `read_spell` resolves by full parse (DMS-515).
- `GLOBAL_SPELLS_DIR` (`src/utils/paths.ts`) is exported now for symmetry
  with `GLOBAL_POTIONS_DIR` and has no consumers yet; DMS-515 is its first
  consumer. It is intentional surface, not dead code.
- Existing `_spells/` content in every installed project keeps working
  untouched. Starter spells and `rules/spells.md` gain the new fields in a
  follow-up, not in this PR.
- The old auto-categorization (`categorizeSpell`) stays as the fallback for
  files with no `type`; new spells should declare `type` explicitly.

## References 📚

- Schema reference: `docs/SPELL.md`
- Validated examples: `docs/spell-examples/`
- Zod schema + helpers: `src/schema/spell.ts`
