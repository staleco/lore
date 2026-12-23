# Charm TUI and terminal design plan

**Status: read-only browser implemented (local pre-1.0) ·
[ADR 0014](../decisions/0014-charm-tui-package.md).** This plan defines which
[Charm](https://charm.land/) libraries and tools Lore incorporates, how Lore's brand theme maps to
the terminal, and the phased milestones for interactive terminal polish.

## Charm product adoption list

### Embedded in `@staleco/lore-tui` (Go companion package)

| Product                                    | Status              | Role in Lore                                                                                                                                                                                                                                                                        |
| ------------------------------------------ | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Bubble Tea** (`charm.land/bubbletea/v2`) | Implemented (local) | Core TUI state machine and event loop behind `lore tui`.                                                                                                                                                                                                                            |
| **Lip Gloss** (`charm.land/lipgloss/v2`)   | Implemented (local) | Adaptive dark/light layout, borders, status pills and typography hierarchy.                                                                                                                                                                                                         |
| **Bubbles** (`charm.land/bubbles/v2`)      | Implemented (local) | Interactive widgets (`viewport`, `textinput`, `spinner`, `help`, `key`, `table` for ADR and project overview views).                                                                                                                                                                |
| **Glamour** (`charm.land/glamour/v2`)      | Implemented (local) | Lore-themed Markdown rendering and syntax-highlighted code blocks in `lore tui`.                                                                                                                                                                                                    |
| **Log** (`charm.land/log/v2`)              | Implemented (local) | Optional sanitized stderr debug logging (`--debug`); never logs document text or writes to stdout.                                                                                                                                                                                  |
| **Huh** (`charm.land/huh/v2`)              | Implemented (local) | Interactive project onboarding and checkout-linking wizard (`lore tui onboard`), with opt-in [assisted-discovery](roadmap.md#assisted-discovery) prefill for `--workspace` and delegation of atomic writes to Lore's CLI; interactive client preview and consent flows are planned. |

### External ecosystem tooling (not embedded in Lore's runtime)

| Product                | Status                   | Role in Lore                                                                                                                                                    |
| ---------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Crush** (`crush`)    | Planned (T4)             | Evaluate as an MCP client candidate in [client compatibility](../../packages/docs-public/reference/client-compatibility.md) after MVP 6.                        |
| **VHS** and **Freeze** | Scripts implemented (T4) | Dev-only scripted terminal GIFs and screenshots (`scripts/demos/`) for [site/](../../site/README.md) and [README.md](../../README.md) using synthetic projects. |

### Explicitly excluded

- **Glow:** superseded by embedding **Glamour** directly inside `lore tui` under Lore's confinement
  and policy rules.
- **Gum:** superseded by using **Huh** natively in Go without spawning shell scripts.
- **Mods and Fantasy:** Lore is model-agnostic over MCP and does not manage LLM credentials or
  inference loops.
- **Soft Serve:** outside Lore's local-first, no-Git-invocation boundary.

## Lore terminal theme

Lore's terminal appearance mirrors the documentation site's **Archival Drafting Paper** (light) and
**Illuminated Twilight** (dark) palette defined in
[`site/src/styles/tokens.css`](../../site/src/styles/tokens.css) (imported by
[`site/src/styles/global.css`](../../site/src/styles/global.css)).

| Token   | Illuminated Twilight (dark) | Archival Drafting Paper (light) | Terminal role                                        |
| ------- | --------------------------- | ------------------------------- | ---------------------------------------------------- |
| Canvas  | `#10121c`                   | `#f6f3ec`                       | Primary background / dark code block ground          |
| Surface | `#171a28`                   | `#ffffff`                       | Card/header/code block surface                       |
| Subtle  | `#262b3d`                   | `#ece8dd`                       | Secondary bar / selected tint                        |
| Ink     | `#f3f1ea`                   | `#141726`                       | Primary text and titles                              |
| Body    | `#a4a29a`                   | `#5c5a54`                       | Body prose and secondary descriptions                |
| Muted   | `#84817a`                   | `#7c7970`                       | Borders, line numbers, help hints                    |
| Cobalt  | `#6b93ff`                   | `#2653d6`                       | Active focus border, headings, links, matching paths |
| Iris    | `#b094e8`                   | `#7a56b8`                       | ADR/decision accents, category pills, blockquotes    |
| Rose    | `#f08ab0`                   | `#d65c8a`                       | Inline code, errors (`FAIL`), deprecated status      |
| Emerald | `#4cd396`                   | `#1d7a52`                       | `READ-ONLY` badge, `PASS`, verified/accepted status  |
| Amber   | `#f2b450`                   | `#c9831a`                       | `WARN`, proposed/experimental status                 |

### Terminal behavior rules

- **Adaptive light/dark:** `lore tui` detects terminal background automatically via Bubble Tea v2
  (`tea.BackgroundColorMsg`) and provides an explicit `t` key to switch between Illuminated Twilight
  and Archival Drafting Paper.
- **`NO_COLOR` and scriptability:** Both `lore tui` and the Node CLI honor `NO_COLOR`.
  Non-interactive CLI commands (`status`, `doctor`, `search`, `list`, `adr`, `project list`) apply
  subtle Lore styling only when stdout is an interactive TTY and emit plain unstyled text when piped
  or redirected.
- **Sanitized output:** Untrusted Markdown, frontmatter and paths always strip terminal control and
  bidi sequences before styling or Glamour rendering.

## Milestones

### T1 — Lore-themed Charm TUI polish _(implemented, local)_

- Replace placeholder ANSI colors in `packages/lore-tui` with the exact Illuminated Twilight /
  Archival Drafting Paper Lip Gloss v2 palette and custom Glamour v2 Markdown stylesheet.
- Add a document metadata header strip (title, relative path, category pill, status pill, line
  count), `bubbles/v2/spinner` loading state, `bubbles/v2/help` + `bubbles/v2/key` toggleable
  keybinding bar (`?`), `bubbles/v2/table` ADR (`2`, with read-only `n` ADR template preview via
  `lore adr template --json`) and project overview (`3`, with read-only diagnostic health summary
  via `lore status`/`doctor --json` and `lore docs check --json` audit counts + `d` findings table
  that jumps to `1 Docs` on `Enter`) views, a read-only MCP Skills (`4`) view (`prompts/list` &
  `prompts/get` with `f` focus input, `e` read-only portable template preview via
  `lore skill template --json`, plus opt-in local learning progress display and `[y/N]`-confirmed
  `p`/`d`/`X` record/remove/clear actions on `learn` delegating atomically to
  `lore skill progress`), search match snippets and scroll progress indicator.
- Add optional sanitized stderr debug logging (`--debug`).

### T2 — Lore-themed TTY output for non-interactive CLI _(implemented, local)_

- Add a zero-dependency Node 24 TTY theme helper (`src/cli/theme.ts`) using Lore's semantic palette
  only on interactive TTY stdout when `NO_COLOR` is unset.
- Style `status`, `doctor` (`PASS`/`WARN`/`FAIL`), `search`, `list`, `adr` and `project list` while
  keeping piped/test output 100% plain text.

### T3 — Interactive `Huh` workflows _(onboarding, linking and discovery prefill implemented, local)_

- **Implemented:** `lore tui onboard` (`charm.land/huh/v2`) provides a Lore-themed guided wizard for
  registering a project or linking checkouts with live `lore policy check` validation, verified
  policy summary and command preview, and explicit confirmation, delegating writes exclusively to
  Lore's atomic registry CLI. Passing `--workspace PATH` with opt-in `discovery: assisted` prefills
  the wizard read-only from `discoverWorkspace()` without reading Markdown or auto-applying changes.
- **Planned:** Interactive client preview/consent flows once a client reaches verified installation
  status.

### T4 — Synthetic `VHS` / `Freeze` demos and `Crush` evaluation _(demo harness implemented, local)_

- **Implemented:** Reproducible `VHS` tapes (`scripts/demos/tapes/*.tape`), Lore Illuminated
  Twilight `Freeze` config (`scripts/demos/freeze.json`), disposable synthetic Atlas fixture
  (`scripts/demos/fixture.ts`), `pnpm run demos:record` runner (`--dry-run` verification and
  `--site` output to `site/public/demos/`), and the Interactive Charm TUI + auto-discovering
  `DemoShowcase` section in [`site/src/pages/cli.astro`](../../site/src/pages/cli.astro).
- **Next:** Render and commit GIF/SVG captures with `pnpm run demos:record -- --site` once `vhs` and
  `freeze` are installed locally, then evaluate `Crush` as an MCP client candidate in
  [client compatibility](../../packages/docs-public/reference/client-compatibility.md) after MVP 6.
