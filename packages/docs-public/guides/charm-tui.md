# Use the interactive Charm TUI

**Implemented (local pre-1.0, checkout only) ·
[ADR 0014](../../../docs/decisions/0014-charm-tui-package.md).** Lore includes an optional Go Charm
v2 terminal UI companion (`packages/lore-tui`) behind `lore tui`. The standalone npm package omits
the TUI; use `lore list`, `lore search`, `lore read`, `lore project` and `lore link` there instead.
From a [source checkout](../reference/cli.md#source-checkout), the TUI gives you two interactive
workflows:

1. **Read-only documentation browser (`lore tui`)** — split-pane navigation, live search, category
   and ADR filters, and Lore-themed Markdown rendering (`Bubble Tea`, `Bubbles`, `Lip Gloss`,
   `Glamour`).
2. **Guided onboarding and linking wizard (`lore tui onboard`)** — interactive `Huh` forms with live
   validation, command preview and explicit confirmation that delegate writes exclusively to Lore's
   atomic Node CLI.

The TUI never bypasses Lore's confinement, exclusions or policy limits. Browse mode always launches
Lore's own stdio MCP server in `--read-only` mode and terminates the child server cleanly on exit or
`Ctrl+C`.

## Build the optional TUI binary

Non-TUI commands (`search`, `read`, `list`, `adr`, `status`, `doctor`, `project`, `link`, `edit`)
require only Node.js 24 and work without Go. To use `lore tui` from a local checkout, install Go
matching [`packages/lore-tui/go.mod`](../../lore-tui/go.mod) (`1.26.0` or newer) and build once from
the Lore checkout root:

```sh
pnpm run build:tui
```

This compiles `packages/lore-tui/bin/lore-tui`. Re-run `pnpm run build:tui` whenever you pull or
make changes under `packages/lore-tui/`. If the binary is missing, `lore tui` exits `1` with build
instructions while every other CLI command continues working normally.

## Browse documentation read-only

Launch the browser with **one explicit selector** in an interactive terminal:

```sh
# From inside a linked checkout
lore tui --workspace "$PWD"

# By registered project ID from anywhere
lore tui --project project-1

# Directly against a policy file (with optional root assertion)
lore tui --config "$HOME/Code/project-1/documentation/lore.config.json"
lore tui --config "$HOME/Code/project-1/documentation/lore.config.json" \
  --root "$HOME/Code/project-1/documentation/docs"
```

Lore verifies the read-only binding before spawning `lore-tui`. An unlinked checkout, ambiguous
mapping or invalid policy fails closed with exit `1`. To [switch projects](workspace-selection.md),
quit with `q` and launch `lore tui --project project-2`. For side-by-side reading, keep the first
browser open and launch the other in a separate terminal.

### Keybindings

| Key                   | Action                                                                                                                                                                                                                                                                            |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `j` / `k`             | Move selection down / up in lists/tables or scroll the reading pane                                                                                                                                                                                                               |
| `enter`               | Open the highlighted document, ADR row, overview category or skill prompt                                                                                                                                                                                                         |
| `1` / `2` / `3` / `4` | Switch views: Docs browser (`1`), ADR table (`2`), Project overview (`3`, with read-only diagnostic health strip via `status`/`doctor --json` when launched with `--workspace` or `--project`), Read-only skills (`4`)                                                            |
| `esc`                 | Return from search, skill focus, or another view back to the Docs browser                                                                                                                                                                                                         |
| `tab`                 | Switch focus between the sidebar and the reading pane (Docs and Skills views)                                                                                                                                                                                                     |
| `/`                   | Focus live search (queries Lore's `search_docs` tool)                                                                                                                                                                                                                             |
| `f`                   | Focus optional skill topic input in `4 Skills` view (queries MCP `prompts/get` with `focus`; `learn` also displays opt-in saved local progress when present)                                                                                                                      |
| `e`                   | In `4 Skills` view (with `--workspace` or `--project`), cycle read-only portable template previews (`prompt` → `agent-skill` → `slash-command` → `vscode-prompt`) via `lore skill template --json` with zero disk writes                                                          |
| `p` / `d` / `X`       | In `4 Skills` on `learn` (with `--workspace` or `--project`), record/update a topic (`p`, `tab` cycles status), remove a saved topic (`d`), or clear all saved progress (`X`), each requiring explicit `[y/N]` confirmation and delegating atomic writes to `lore skill progress` |
| `c`                   | Cycle category filter in Docs view                                                                                                                                                                                                                                                |
| `a`                   | Toggle ADR / decisions filter in Docs view                                                                                                                                                                                                                                        |
| `t`                   | Switch between Illuminated Twilight (dark) and Archival Drafting Paper (light)                                                                                                                                                                                                    |
| `r`                   | Refresh the active view from the MCP server                                                                                                                                                                                                                                       |
| `?`                   | Toggle the full keybinding help bar                                                                                                                                                                                                                                               |
| `q`, `ctrl+c`         | Quit and shut down the child MCP server                                                                                                                                                                                                                                           |

### Theme and `NO_COLOR`

`lore tui` detects your terminal's light or dark background automatically and renders Markdown using
Lore's [terminal theme](../../../docs/plans/charm-tui.md#lore-terminal-theme). Press `t` at any time
to flip themes. Set `NO_COLOR=1` to disable colors across the TUI and debug logs. Untrusted
Markdown, frontmatter and paths are stripped of terminal control and bidi sequences before
rendering.

## Onboard or link a project with `lore tui onboard`

To register a new project or link checkouts without memorizing CLI flags, run:

```sh
lore tui onboard
lore tui onboard --workspace "$HOME/Code/project-2/dashboard"
```

When `--workspace PATH` is supplied and opt-in assisted discovery is enabled
(`lore discovery set assisted`), Lore inspects the checkout boundary read-only without reading
Markdown and prefills the wizard's action (`add` or `link`), suggested or existing project ID,
policy path and checkout directory (still defaulting to read-only and requiring explicit
confirmation). If assisted discovery is disabled (`explicit`) or `lore.config.json` is invalid, the
command fails closed before launching the TUI; if the workspace is already linked, it prints the
existing project ID and exits `0`.

The wizard walks through three steps:

1. **Choose an action and project ID** — register a new project (`project add`) or link checkouts to
   an existing project (`link`), validating the 1–64 character ID format inline.
2. **Enter paths and access preference** — supply an existing absolute `lore.config.json` path (for
   new registrations), comma-separated absolute checkout directories and a read-only (default) or
   read-write preference.
3. **Preview and confirm** — review the exact `lore` command that will run and choose **Apply** or
   **Cancel** (`Esc` or `Ctrl+C` aborts with zero registry changes).

On confirmation, `lore-tui` delegates `lore init --registry-only` and `lore project add` or
`lore link` to Lore's Node CLI. The wizard never scaffolds files in its launch directory. For a new
policy, run [lore init](manage-projects.md#register-once) in the project first. Rebuild the TUI
after upgrading from a wizard that called bare `lore init`.

## Debug tracing (`--debug`)

Append `--debug` to either mode to emit sanitized Charm `Log` diagnostics (MCP lifecycle events,
tool names, durations and wizard step status) to stderr:

```sh
lore tui --project project-1 --debug 2>/tmp/lore-tui-debug.log
lore tui onboard --debug 2>/tmp/lore-tui-debug.log
```

Debug logs never write to stdout and never log raw document text, policy contents or search queries.
Inspect the log file after exiting the TUI.

## Record synthetic terminal demos (`VHS` and `Freeze`)

Reproducible demo scripts live under `scripts/demos/` and run strictly against a disposable
synthetic Atlas project with an isolated `XDG_CONFIG_HOME` (never touching real repositories or
`~/.config/lore`). Verify the fixture, tapes and CLI output without installing `vhs` or `freeze`:

```sh
pnpm run demos:record -- --dry-run
```

With `vhs` and `freeze` installed locally (for example, `brew install vhs freeze`) and the local TUI
binary built (`pnpm run build:tui`), render GIFs and SVG snapshots to a temporary directory or
directly into `site/public/demos/` (which `/cli/#demos` renders automatically on build):

```sh
pnpm run demos:record -- --output "$(mktemp -d)"
pnpm run demos:record -- --mode vhs --only tui-browse --output "$(mktemp -d)"
pnpm run demos:record -- --site
```

`--site` writes regular non-symlink files under `site/public/demos/` for the Astro documentation
site as described in the
[Cloudflare guide](../../../docs/guides/cloudflare.md#add-or-remove-site-files).

## Troubleshooting

- **`Interactive terminal required` (exit `1`):** `lore tui` refuses non-TTY stdin/stdout. Use
  [non-interactive document commands](browse-and-read-docs.md) (`lore search`, `lore list`,
  `lore read`, `lore adr`) or `lore project` / `lore link` in scripts and pipes.
- **`Optional Lore TUI binary is not installed` (exit `1`):** run `pnpm run build:tui` from the Lore
  checkout root with Go installed.
- **`Could not bind the requested project read-only` (exit `1`):** run
  `lore status --workspace PATH` or `lore status --project ID` to see whether the checkout is
  unlinked, ambiguous or pointing at a moved policy.
- **Stale TUI behavior after pulling updates:** re-run `pnpm run build:tui` to recompile the local
  Go binary.
