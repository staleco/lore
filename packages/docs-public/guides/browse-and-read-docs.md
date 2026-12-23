# Browse, search and read docs from the terminal

**Implemented (local pre-1.0).** Use the [installed CLI](../reference/cli.md#cli-setup) (or
`pnpm lore` from the Lore checkout root) to list, search and read Markdown documentation and
Architecture Decision Records (ADRs) directly from your terminal. Every document command opens a
fresh read-only session and never edits files, even for projects registered with write access.

For interactive full-screen browsing with rendered Markdown, see the
[Charm TUI guide](charm-tui.md). For registering and linking repositories first, see
[manage projects](manage-projects.md).

## Command summary

| Goal                                  | Command                                     | Selector                                           |
| ------------------------------------- | ------------------------------------------- | -------------------------------------------------- |
| Find text in paths or lines           | `lore search QUERY`                         | `--workspace` or `--project`                       |
| Read one document                     | `lore read DOCUMENT`                        | `--workspace` or `--project`                       |
| Filter visible documents              | `lore list`                                 | `--workspace` or `--project`                       |
| Browse decisions                      | `lore adr list`, `read`, `next`, `template` | `--workspace` or `--project`                       |
| Audit links, anchors and ADR metadata | `lore docs check`                           | `--workspace`, `--project`, or `--config [--root]` |

## Choose a selector: `--workspace` or `--project`

Lore never guesses a project from your working directory alone. Supply **exactly one** selector on
every document command:

- **`--workspace PATH`** resolves an absolute directory inside a linked checkout (for example
  `--workspace "$PWD"` from your shell). Useful when working inside a shared or secondary checkout
  such as `~/Code/project-2/dashboard`.
- **`--project ID`** selects a registered project directly by ID from anywhere on your machine,
  without needing to sit inside a linked repository.

Supplying neither selector or both together exits `2` before reading the registry. Try the same
filename in both [example projects](manage-projects.md#check-both-projects):

```sh
lore read hello.md --project project-1
lore read hello.md --project project-2
```

For the examples below, substitute paths and ADR numbers that exist in your own docs.

## Search and read Markdown

Search matches a case-insensitive literal substring across relative paths, frontmatter and body
lines:

```sh
lore search "authentication" --workspace "$PWD"
lore search "retry" --project project-1
```

Lore prints each matching relative path with one-based line numbers and clamped snippets, bounded by
the project's [policy limits](../architecture/configuration.md#example-policy). A path-only match
prints the path with no snippet lines, and `No matches.` is a successful (`0`) result.

Read a document by its path relative to the project's `docsRoot` (omit the `docs/` prefix itself):

```sh
lore read architecture/overview.md --workspace "$PWD"
lore read guides/setup.md --project project-1
```

Line endings are normalized to LF and terminal control characters are replaced before display.

## List documents with filters

Browse a project's accessible documents without knowing exact filenames:

```sh
lore list --project project-1
lore list --category decisions --status accepted --project project-1
lore list --status proposed --limit 20 --workspace "$PWD"
```

Each line shows the relative path, plus `[status]` and title from frontmatter when present. Requests
above the policy's `maxListLimit` are clamped and report how many documents were shown out of the
total matched. `No documents.` exits `0`.

## Work with ADRs

The `lore adr` subcommands read the project's configured `adr.directory` and numbering rules so you
do not need to remember whether a project stores decisions under `decisions/` or `records/`, or
whether it uses numbered bucket subdirectories or flat files.

```sh
# List ADRs in the project's configured ADR directory
lore adr list --project project-1
lore adr list --status accepted --workspace "$PWD"

# Read a single ADR by short or zero-padded number
lore adr read 4 --project project-1
lore adr read 0004 --workspace "$PWD"

# Preview the highest number, next padded ID and filename prefix
lore adr next --project project-1

# Scaffold a policy-compliant ADR Markdown template to stdout (read-only)
lore adr template "Use retry queue" --project project-1
```

### Bucketed vs. flat ADR paths

Projects control ADR layout in `lore.config.json`:

- **Bucketed** (`"bucketSize": 25`, `"firstBucketStartsAtZero": true` or `false`): `lore adr next`
  prints `Highest`, `Next`, `Bucket` (for example `decisions/000-025`) and `Prefix`
  (`decisions/000-025/0005-`).
- **Flat** (`"bucketSize": null`, omitting `firstBucketStartsAtZero`): `lore adr next` omits
  `Bucket` and prints `Prefix` directly under the decision directory (`decisions/0005-`).

`lore adr read NUMBER` resolves decisions by filename prefix in both layouts and rejects missing,
over-width or duplicate numbers with exit `1`.

## Audit documentation integrity

Run a confined read-only integrity check across a project's visible Markdown documents without
writing files or invoking Git:

```sh
lore docs check --project project-1
lore docs check --workspace "$PWD" --errors-only
lore docs check --config "$HOME/Code/project-1/documentation/lore.config.json" --json
```

Lore checks unreadable/oversized files, unclosed frontmatter, broken internal Markdown links and
`#anchor` targets, duplicate ADR numbers and ADR frontmatter consistency. Exits `0` when zero errors
are found (warnings allowed) and `1` when errors are reported.

## Terminal styling and scripts

When stdout is an interactive TTY and `NO_COLOR` is unset, `list`, `search`, `adr` and `docs check`
apply subtle Lore terminal colors
([terminal theme](../../../docs/plans/charm-tui.md#lore-terminal-theme)). When output is piped,
redirected or run with `NO_COLOR=1`, Lore emits plain unstyled text. Pass `--json` on supported
read-only commands for unstyled UTF-8 JSON stdout:

```sh
NO_COLOR=1 lore adr list --status accepted --project project-1
lore list --project project-1 --json
lore read decisions/0004-ownership.md --project project-1 | less
```

## Common errors and recovery

| Symptom                  | Exit code | What to check                                                                                   |
| ------------------------ | --------- | ----------------------------------------------------------------------------------------------- |
| Usage error              | `2`       | Supply exactly one of `--workspace` or `--project`, a positive `--limit` and a relative path.   |
| `No project linked...`   | `1`       | Run `lore project list` and link the checkout with `lore link ID --repo "$PWD"`.                |
| `Unknown project...`     | `1`       | Check `lore project list` or register the project with `lore project add` / `lore tui onboard`. |
| `ADR not found`          | `1`       | Run `lore adr list` to see available numbers in the project's ADR directory.                    |
| `Multiple files matched` | `1`       | Two visible files share the same numeric prefix; inspect the decision directory directly.       |
| Size or access error     | `1`       | Confirm the file is regular UTF-8 Markdown, not excluded, and within `limits.maxDocBytes`.      |

See the [CLI reference](../reference/cli.md#document-commands) for the full flag contract and
[workspace selection](workspace-selection.md) for `.git` boundary and alias rules.
