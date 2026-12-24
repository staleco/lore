# Lore CLI

**Local pre-1.0.** On macOS, use the [installed command](#cli-setup) with Node.js 24. From a Lore
checkout you can replace `lore` with `pnpm lore` using the [pinned pnpm](../../../package.json).

```sh
lore version
lore status
lore status --platform opencode
lore doctor --config "$HOME/Code/project-1/documentation/lore.config.json"
```

## Command map

| I want to...                                 | Start with                                                                                                                                                                                       |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Install or remove the CLI                    | [CLI setup](#cli-setup)                                                                                                                                                                          |
| Check versions, bindings and client evidence | [`version`](#commands), [`status`](#commands), [`doctor`](#commands), [`completion`](#commands)                                                                                                  |
| Check or change product analytics            | [`telemetry`](#optional-product-analytics)                                                                                                                                                       |
| Create a policy or project                   | [`init`](#project-initialization), [`policy template`](#policy-commands), [`policy check`](#policy-commands)                                                                                     |
| Register, link or edit projects              | [`project`](#registry-commands), [`link`](#registry-commands), [`unlink`](#registry-commands), [`edit`](#registry-commands), [`discovery`](#registry-commands), [`discover`](#registry-commands) |
| Search, list or read documents               | [`search`](#document-commands), [`list`](#document-commands), [`read`](#document-commands)                                                                                                       |
| Work with decisions                          | [`adr list/read/next/template`](#document-commands)                                                                                                                                              |
| Audit Markdown and links                     | [`docs check`](#document-commands)                                                                                                                                                               |
| Use developer enablement prompts             | [`skill`](#skill-commands)                                                                                                                                                                       |
| Browse or onboard interactively              | [`tui`](#interactive-tui-command), [`tui onboard`](#interactive-tui-command)                                                                                                                     |
| Manage the OpenCode plugin                   | [`install opencode`](#client-commands), [`restore opencode`](#client-commands)                                                                                                                   |

The sections below define the full flags, exit codes and guarantees.

## CLI setup

Choose one installation per account. Check `command -v lore` and `command -v lore-mcp` before
installing. Resolve conflicts with the original installer. Installing Lore doesn't register a
project or configure an assistant. To opt out of [telemetry](../guides/telemetry.md) before first
use, run `export POSTHOG_TELEMETRY=0`.

### npm on Intel macOS

Use Node.js 24 and npm. Check `npm view @staleco/lore version` for a published release. If none is
available, use the [checkout](#source-checkout). For the latest published version:

```sh
npm install -g @staleco/lore
command -v lore
command -v lore-mcp
lore version
```

Both commands should resolve under `$(npm prefix -g)/bin`. `lore version` prints `lore` followed by
the installed version. Use [`lore-mcp`](../guides/local-mcp-server.md#manual-configuration-on-macos)
for a stdio server. The package needs no clone, pnpm or Go. The TUI and OpenCode plugin management
require the checkout.

Repeat the install to upgrade, or replace `VERSION` in `npm install -g @staleco/lore@VERSION` with a
published version. Before downgrading, check [registry compatibility](registry.md). To remove both
commands, run `npm uninstall -g @staleco/lore` with the same prefix. Your registry, policies and
Markdown stay in place. Review client launch paths after switching installations.

### Docker

For a release with a GHCR image, use Docker with Linux containers on AMD64 or ARM64. Replace
`VERSION` with the published version **without** the `v` prefix:

```sh
docker run --rm --read-only ghcr.io/staleco/lore:VERSION version
```

The non-root container runs the CLI and prints `lore VERSION`. It doesn't install host commands or
see your project by default. To check a policy from its owner's directory, mount only the trusted
project read-only. This example assumes `lore.config.json` points to `./docs`:

```sh
docker run --rm --read-only --mount "type=bind,src=$PWD,dst=/project,readonly" \
  ghcr.io/staleco/lore:VERSION policy check --config /project/lore.config.json
```

Use a newer published tag to upgrade. `--rm` removes the stopped container. To remove the cached
image, run `docker image rm ghcr.io/staleco/lore:VERSION`.

### Source checkout

Use [Node.js 24.20.0](../../../.node-version) and the [pinned pnpm](../../../package.json). Keep the
clone in a permanent folder and run `pnpm install --frozen-lockfile` there.

From the trusted checkout root, run `pnpm run install:cli` or `pnpm run uninstall:cli` for a
read-only preview. Append `--apply` once to make the change. These scripts run without prompts. They
exit `0` on success (including an already satisfied request), `1` on conflict or operational failure
and `2` on extra arguments, duplicate or unknown flags. See the
[first-run example](../../../README.md#install-the-cli) and the
[Mac home folder layout](../guides/registry-design.md#find-your-home-folder).

- **Install:** create missing `.local` and `bin` directories under `HOME`, then link
  `~/.local/bin/lore` to this checkout's executable `src/cli/main.ts`. Keep a private
  `.lore-link.json` receipt beside it. Use an existing canonical absolute home outside repositories.
  Directories from home through `bin` must be developer-owned, without symlinks or group or world
  write access. Setup never changes existing permissions, shell profiles or client registrations.
- **Run:** the link uses `node` from `PATH`. Ensure `command -v lore` resolves to this link and
  `node --version` matches [the pin](../../../.node-version) in each shell. If another command wins,
  review shell aliases and `PATH` order. Setup checks only the destination. Updates to the checkout,
  including local edits, take effect on the next invocation.
- **Remove:** preview `pnpm run uninstall:cli`, then run `pnpm run uninstall:cli --apply` from the
  same checkout. Lore checks the target, link and directory identities and receipt before removal.
  It leaves directories, the [project registry](registry.md), documents and unrelated commands in
  place. Uninstall before moving the checkout, then install again from its new location.

**Conflicts and recovery.** A manual link, a dangling link to a moved checkout or an unmatched
receipt blocks setup. Inspect `ls -la "$HOME/.local/bin"` and `readlink "$HOME/.local/bin/lore"`. If
the checkout already moved, restore it to its original path before uninstalling where possible.
Otherwise, preserve conflicting entries and move aside only artifacts you can identify as your old
installation. Preview again before applying.

Setup serializes writers with `.lore-link.lock` in the same directory. Link and receipt changes are
separate operations. An interruption can leave a lock, staging file or incomplete pair. Confirm no
setup is active and verify ownership before moving aside any leftover file. Never remove files by
pattern. Use a trusted local filesystem that supports symbolic and hard links; path checks cannot
exclude a hostile process racing each operation.

## Commands

`lore --help` lists the commands in your installation. Use it to check availability when a
development checkout and a release report the same package version.

- `version` or `--version` prints `lore` and the package version, for example `lore 0.1.0`.
- `completion (zsh | bash | fish)` prints a static read-only shell completion script to stdout
  covering commands, subcommands, help topics, options and synced enum choices across all three
  shells without modifying shell profiles or requiring a registry (for example,
  `source <(lore completion zsh)` or saving to your shell's completion directory).
- `status` reports the running Node version, availability of this installation's MCP entrypoint and
  evidence for the requested checks. With no options it inspects only the local installation.
- `doctor` runs the same checks and adds individual `PASS`, `WARN` and `FAIL` results and totals.
- `help`, `--help` or no arguments prints global usage. Use `help COMMAND` or `COMMAND --help` for a
  specific command.

Commands are non-interactive unless they open an editor or terminal UI: `edit` (which opens `VISUAL`
or `EDITOR`), `discover --prompt`, `tui` and `tui onboard`. Registry commands manage local mappings.
Client changes require explicit consent.

### Command help

Use either form with a command group or an exact subcommand path. Each pair prints the same page:

```sh
lore help project
lore project --help

lore help project add
lore project add --help

lore help skill progress clear
lore skill progress clear --help
```

Groups list their subcommands. Individual pages show usage, options, an example and related
commands. Help prints human-readable text to stdout and exits `0` without running the command,
reading stdin or requiring a project, registry or terminal.

Supply only command names. Unknown topics, operands or additional flags (including `--json`) exit
`2` with guidance on stderr and empty stdout. For example, use `lore project show --help` to see
where the project ID belongs.

## Document commands

Search, list or read a [linked project's documentation](../guides/workspace-selection.md) or ADRs
directly from the terminal. Every document command requires **exactly one** selector:
`--workspace PATH` (an absolute directory in a linked checkout) or `--project ID` (a registered
project ID). [Switch projects](../guides/workspace-selection.md) by changing that selector on the
next command. Substitute documents and decision numbers that exist in your project.

```sh
lore search "authentication" --workspace "$HOME/Code/project-1/frontend"
lore read hello.md --workspace "$HOME/Code/project-1/backend"
lore read hello.md --project project-2
lore list --category decisions --status accepted --project project-1
lore adr list --status accepted --workspace "$HOME/Code/project-1/frontend"
lore adr read 4 --project project-1
lore adr next --project project-1
lore adr template "Use retry queue" --project project-1
lore docs check --workspace "$HOME/Code/project-1/frontend"
lore docs check --config "$HOME/Code/project-1/documentation/lore.config.json" --json
```

- **`search QUERY`** matches a case-insensitive literal substring in relative paths and lines,
  including frontmatter. Quote phrases. Lore trims the query and prints each matching path followed
  by one-based line numbers and snippets. A path-only match has no snippets. The project's defaults
  limit the files and lines shown, and long snippets end in `...`. If more files matched, Lore
  reports how many it showed out of the total. `No matches.` is a successful result.
- **`read DOCUMENT`** prints the Markdown including frontmatter. Use a path from search or list,
  relative to the documentation root, not the workspace. Omit the root directory itself. For
  example, the backend read above opens `~/Code/project-1/documentation/docs/hello.md` in the
  [example layout](../guides/manage-projects.md). CRLF becomes LF. Lore preserves tabs and line
  breaks in Markdown and replaces terminal control characters in displayed text.
- **`list [--category NAME] [--status VALUE] [--limit N]`** lists visible Markdown documents with
  optional case-insensitive category and frontmatter status filters. Each line prints the relative
  path along with `[status]` and title when present, bounded by the project's list limits.
  `No documents.` is a successful result.
- **`adr list [--status VALUE] [--limit N]`** lists decisions under the project's configured
  `adr.directory` without requiring you to remember its folder name.
- **`adr read NUMBER`** resolves one ADR by its numeric prefix (short or zero-padded, for example
  `4` or `0004`) and prints its Markdown. Missing, over-width or ambiguous numbers exit `1`.
- **`adr next`** prints the highest existing ADR number (`none` if empty), next padded number,
  bucket directory (omitted for flat `"bucketSize": null` policies) and suggested filename prefix.
- **`adr template TITLE [--slug SLUG] [--status VALUE]`** prints a read-only, policy-compliant ADR
  Markdown scaffold (with frontmatter `number`, `title`, ISO `date`, `status` defaulting to
  `proposed` and standard sections) to stdout without creating files. Pass `--json` to inspect both
  `suggestedPath` (respecting bucketed or flat `adr` policies) and `content`.
- **`docs check (--workspace PATH | --project ID | --config PATH [--root PATH]) [--errors-only] [--json]`**
  runs a confined, read-only integrity audit across all visible Markdown documents inside `docsRoot`
  without writing files, probing outside `docsRoot`, or invoking Git. Checks unreadable/oversized
  files (`document-unreadable`), unclosed frontmatter (`unclosed-frontmatter`), broken internal
  Markdown links (`broken-link`), broken internal heading/HTML anchors (`broken-anchor`),
  out-of-root relative link warnings (`external-relative-link`), duplicate ADR numbers
  (`duplicate-adr-number`), ADR frontmatter `number` mismatches (`adr-frontmatter-mismatch`) and
  missing ADR `title`/`status` warnings (`adr-missing-metadata`). Pass `--errors-only` to hide
  warning rows while keeping exact `totals.warnings`. Exits `0` when zero errors are found (warnings
  allowed), `1` when errors are found (emitting the completed sanitized text or JSON report to
  stdout alongside a summary on stderr) or when binding fails (empty stdout), and `2` on usage
  errors.

All document commands open a fresh read-only session even for writable registrations. They do not
read stdin. Missing, blank or option-like operands, conflicting `--workspace` and `--project`
selectors, invalid `--limit` or ADR numbers, unsafe path segments and extra or repeated options exit
`2`. An unlinked or ambiguous workspace, unknown project, denied or missing document, ambiguous ADR,
exhausted ADR sequence or file over the policy byte limit exits `1` with empty stdout. Check
`lore status --workspace PATH` or `lore status --project ID`. See
[exit codes](#results-and-exit-status).

## Project initialization

`lore init` prepares the project files and creates or validates the private registry. Run
`lore init` in the directory that should contain `lore.config.json`. It uses that exact directory
without looking for a Git root. The directory must be separate from private registry storage.
`pnpm lore init` from the Lore checkout targets Lore itself.

```sh
lore init
lore policy check --config "$PWD/lore.config.json"
lore project add project-1 --config "$PWD/lore.config.json" --repo "$PWD"
```

- `init` creates or validates the [private registry](registry.md). It creates a missing policy using
  the default `policy template` output and creates `docs/` for the default root (`./docs` or
  `docs`). It preserves existing policies and documents. For a custom root, `init` checks the policy
  fields but leaves directory creation and root verification to you and `policy check`.
- Initialization runs without prompting or reading documents. Review `excludedPaths` before
  registering. Only the explicit `project add` above grants read-only workspace access.
- **Upgrading scripts:** replace bare `init` with `init --registry-only` for the previous
  registry-only behavior and output. This form skips all project inspection and creation.
- Exit `0` reports the result on stdout. Invalid options, including `--force` and `--json`, exit `2`
  before I/O. Operational failures exit `1` with empty stdout and guidance on stderr. Check invalid
  JSON, links, non-directory `docs` entries and permissions. Restore missing registered policies or
  documentation roots from their original source rather than replacing them with defaults.
- The registry, directory and policy are separate operations. A late failure can leave the registry
  or empty `docs/` in place. Policy creation publishes a complete file exclusively; a competing file
  wins. After interruption inspect the directory, preserve unfamiliar files and retry once the
  conflict is resolved.

## Policy commands

Print a starter [`lore.config.json`](lore-config.md) to stdout or validate an existing project
policy and its documentation root offline before registering a project. Neither command writes
files, touches the developer registry or launches MCP probes.

```sh
lore policy template
lore policy template --docs-root ./documentation --bucket-size 25
lore policy template --json
lore policy check --config "$HOME/Code/project-1/documentation/lore.config.json"
lore policy check --config "$HOME/Code/project-1/documentation/lore.config.json" \
  --root "$HOME/Code/project-1/documentation/docs" --json
```

- **`policy template [--docs-root PATH] [--flat | --bucket-size N] [--json]`** prints a valid
  starter `lore.config.json` document to stdout (defaulting to `--docs-root ./docs` and flat ADR
  numbering `"bucketSize": null`). Pass `--bucket-size N` to generate a bucketed ADR configuration
  with `"firstBucketStartsAtZero": true`. `--docs-root` must be a relative subdirectory path without
  `..` or `.`-only segments so the policy stays outside the documentation root. With `--json`,
  stdout emits `{ suggestedFileName: "lore.config.json", policy }`.
- **`policy check --config PATH [--root PATH] [--json]`** verifies the policy file (existence,
  regular file, 1 MiB cap, JSON syntax, schema, `docsRoot` confinement and optional `--root` match)
  and inspects the documentation directory metadata read-only. Exit `0` reports sanitized policy
  metadata (document counts, categories, ADR layout, next ADR prefix, conventions count and excluded
  paths count) with zero workstation paths on stdout. Exit `1` leaves stdout empty and writes
  sanitized recovery guidance to stderr. Relative paths, missing `--config` or unknown options exit
  `2`.

## Skill commands

Print portable, client-agnostic read-only developer enablement prompts
([ADR 0016](../../../docs/decisions/0016-developer-enablement-skills.md)) to stdout without writing
client configuration files, mutating registries or running Git. Optionally track local per-project
learning progress under developer-owned storage
([ADR 0017](../../../docs/decisions/0017-optional-learning-progress.md)).

```sh
lore skill list
lore skill show onboard
lore skill show learn --project project-1 --focus idempotency
lore skill show review --workspace "$HOME/Code/project-1/frontend" --focus staged
lore skill template review --format slash-command
lore skill template onboard --format agent-skill --project project-1 --json
lore skill progress show --project project-1
lore skill progress record idempotency --status in-progress --notes "Reviewed ADR 0004" --project project-1
lore skill progress remove idempotency --project project-1
lore skill progress clear --project project-1 --apply
```

- **`skill list`** lists available built-in skills (`onboard`, `learn`, `review`) with one-line
  descriptions. Requires no project or registry.
- **`skill show NAME [--focus TEXT] [--workspace PATH | --project ID]`** prints the portable
  Markdown skill prompt. Without a selector, it works without a project or registry. Optional
  `--focus TEXT` (non-empty, up to 200 characters) adds a sanitized `## Requested focus` section,
  matching MCP `prompts/get`. Passing `--workspace PATH` or `--project ID` verifies the read-only
  binding first (exiting `1` with empty stdout if unbound, unknown or ambiguous) and appends a
  sanitized read-only project context summary (`describe()` categories, counts, ADR directory rules
  and conventions only—never excluded paths, file bodies or workstation paths). When running
  `skill show learn` on a bound project that already has saved progress, Lore appends a compact
  read-only `## Saved learning progress (local, developer-owned)` section; otherwise output is
  unchanged and no progress files are created.
- **`skill template NAME [--format agent-skill|slash-command|vscode-prompt] [--workspace PATH | --project ID] [--json]`**
  renders a copy-ready portable Markdown template for `onboard`, `learn` or `review` to stdout
  without writing client configuration files. Defaults to `agent-skill` (open Agent Skills
  `SKILL.md` frontmatter); `slash-command` emits YAML frontmatter with `argument-hint` and an
  `$ARGUMENTS` focus placeholder; `vscode-prompt` emits `.prompt.md` frontmatter with
  `${input:focus:...}`. Passing `--workspace PATH` or `--project ID` appends the same verified
  read-only `describe()` project context (and saved `learn` progress when present), failing closed
  with exit `1` and empty stdout on unbound or unknown targets.
- **`skill progress show (--workspace PATH | --project ID)`** displays saved learning topics for one
  verified project without creating any directories or files.
- **`skill progress record TOPIC [--status in-progress|completed|skipped] [--notes TEXT] (--workspace PATH | --project ID)`**
  explicitly opts in and atomically saves or updates one topic (`1–80` printable chars; default
  status `in-progress`; optional single-line `--notes` up to `280` chars; at most `64` topics per
  project) in `$XDG_CONFIG_HOME/lore/progress/<projectId>.json` (or
  `~/.config/lore/progress/<projectId>.json`).
- **`skill progress remove TOPIC (--workspace PATH | --project ID)`** deletes one saved topic and
  removes `<projectId>.json` (and an empty `progress/` directory) when no topics remain.
- **`skill progress clear [--apply] (--workspace PATH | --project ID)`** previews removal by default
  and deletes `<projectId>.json` (and an empty `progress/` directory) only with `--apply`. Owned
  unreadable, oversized or newer-schema files are previewed as unreadable and can still be removed
  for recovery with `--apply`; symlinks, unsafe permissions or links and an active lock still fail
  closed. With `--project ID`, it can also clear an orphaned progress file after
  `lore project remove` without disclosing other projects.

## Interactive TUI command

Requires a [source checkout](#source-checkout). For npm installations, use `lore list`,
`lore search` and `lore read` instead.

Browse a bound project's documentation or onboard/link projects interactively in the terminal using
the optional Go [Charm TUI companion](../../../docs/decisions/0014-charm-tui-package.md)
(`Bubble Tea`, `Bubbles`, `Lip Gloss`, `Glamour`, `Huh` and `Log`). Pass `--debug` for sanitized
stderr lifecycle logging.

```sh
pnpm run build:tui
lore tui --workspace "$HOME/Code/project-2/dashboard"
lore tui --project project-1
lore tui --config "$HOME/Code/project-1/documentation/lore.config.json"
lore tui onboard
lore tui onboard --workspace "$HOME/Code/project-2/dashboard"
```

- **Browse mode** requires **exactly one** selector (`--workspace PATH`, `--project ID` or
  `--config PATH [--root PATH]`), verifies the binding before launch and always runs Lore's stdio
  MCP server read-only. In `2 ADRs` (when launched with `--workspace` or `--project`), pressing `n`
  opens an inline title prompt to preview a numbered ADR scaffold read-only via `lore adr template`
  without writing files. In `3 Overview` (when launched with `--workspace` or `--project`), Lore
  displays read-only diagnostic and `lore docs check` audit counts and lets you press `d` to inspect
  audit findings (`Enter` jumps straight to reading the affected document). In the `4 Skills` view
  on `learn` (when launched with `--workspace` or `--project`), opt-in `p` / `d` / `X` shortcuts
  record, remove or clear local learning progress after explicit `[y/N]` confirmation by delegating
  atomic writes to `lore skill progress`.
- **`onboard` mode** runs a `Huh` form to register a project or link checkouts with live
  `lore policy check` validation, a verified policy summary and command preview, and explicit
  confirmation, delegating atomic registry writes to Lore's own CLI. Passing `--workspace PATH`
  requires opt-in assisted discovery (`lore discovery set assisted`), prefills the form read-only
  from `lore.config.json` or checkout boundary detection, exits `0` without launching if the
  checkout is already linked, and fails closed (`1`) if assisted discovery is disabled or
  `lore.config.json` is invalid.

Both modes require an interactive TTY. If the optional binary is not built or installed yet,
`lore tui` exits `1` with build instructions while all other CLI commands continue to work
unchanged.

## Client commands

**Experimental:** manage the plugin from the original [source checkout](#source-checkout).
Installation requires explicit opt-in and does not establish verified client support.

| Command                                   | Behavior                                                           |
| ----------------------------------------- | ------------------------------------------------------------------ |
| `install opencode [--experimental]`       | Preview the global read-only plugin without writing.               |
| `install opencode --experimental --apply` | Install for this account or confirm the existing owned pair.       |
| `install opencode --apply`                | Exit `1` without writing while client support is unverified.       |
| `restore opencode`                        | Preview removal of an unchanged, owned installation.               |
| `restore opencode --apply`                | Remove the owned plugin and receipt, or succeed if already absent. |

Use an initialized registry and an existing OpenCode configuration directory under the same
configuration base. A conflict exits `1`. Other platforms, `--experimental` on restore, unknown
options and duplicate flags exit `2`. No client command reads stdin, runs the client or edits JSONC.
A successful install confirms files on disk. See the [adapter guide](../guides/opencode-adapter.md)
and [support status](client-compatibility.md).

## Registry commands

| Command                                                                      | Behavior                                                                                         |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `init [--registry-only]`                                                     | [Prepare a project](#project-initialization) or just create or validate the registry.            |
| `edit`                                                                       | Open a staged copy of `projects.json` in `VISUAL` or `EDITOR`, validate and save safely.         |
| `discovery [set explicit\|assisted]`                                         | Print or atomically update the opt-in assisted discovery preference (`explicit` by default).     |
| `discover --workspace PATH [--prompt] [--id ID]`                             | When `discovery` is `assisted`, inspect an unlinked checkout read-only or prompt before linking. |
| `project add ID --config PATH [--root PATH] [--repo PATH]... [--read-write]` | Register a verified policy and optionally link checkouts in the same update.                     |
| `project list`                                                               | List IDs, registered modes and repository counts, including offline projects.                    |
| `project show ID`                                                            | Display only that project's stored settings and local paths.                                     |
| `project remove ID [--unlink]`                                               | Remove a project without touching its files. Pass `--unlink` to drop linked repositories.        |
| `link ID --repo PATH [--repo PATH]...`                                       | Associate one or more existing directories with a verified project.                              |
| `unlink --repo PATH`                                                         | Remove only one mapping, including a missing directory by its exact stored path.                 |

Use absolute paths and a 1–64 character ID with lowercase ASCII letters, digits and internal
hyphens. Only `init` creates a missing registry. `project add` defaults to read-only; `--read-write`
records a developer preference for the project. It cannot enable probe writes or change an MCP
session. Lore resolves aliases without searching for an enclosing repository. It rejects a stored
path that now resolves elsewhere. See [recovery](../guides/registry-recovery.md).

Only `--repo` on `project add` and `link` can repeat. Supply up to 4,096 paths per command, one per
flag. `link` requires at least one; `unlink` accepts exactly one. Missing values, relative paths or
too many arguments exit `2`.

`discover --workspace PATH` exits `1` when `discovery` is `explicit`, when `lore.config.json` is
invalid, or when `--prompt` is passed without an interactive TTY. Without `--prompt`, `discover`
never writes to `projects.json`. With `--prompt`, only an explicit `y`/`yes` confirmation registers
a read-only project or links the checkout and verifies the resulting binding; declining or
interrupting leaves the registry untouched.

For explicit registration after `lore init` in `~/Code/project-1/documentation`:

```sh
lore project add project-1 --config "$HOME/Code/project-1/documentation/lore.config.json" \
  --repo "$HOME/Code/project-1/documentation" --repo "$HOME/Code/project-1/frontend"
```

Both paths must exist. On success, `lore project list` shows two links for a new project. Aliases of
one directory count once. Repeating `project add` with matching settings can add links; omitted
paths stay linked. A missing directory, conflicting mapping or registry limit failure exits `1`
without saving any part of the request. Correct the request and retry the whole batch.

Repeating an identical operation, removing an absent project or unlinking an absent mapping succeeds
without rewriting the registry. `project remove ID` refuses to remove a project that still has
linked repositories unless `--unlink` is supplied; with `--unlink`, Lore removes the project and its
mappings in one atomic update without touching any checkout files. Removal also works when a
project's policy or checkouts have already moved or been deleted.

`edit` requires an interactive TTY and parses `VISUAL` (falling back to `EDITOR`) into an executable
and arguments without a shell, supporting quoted paths and flags such as `code --wait`. It stages a
private `0600` copy inside a `0700` temporary directory without holding `projects.lock`, validates
the full schema, uniqueness and storage separation on exit `0`, rejects concurrent changes to the
live file, skips rewriting on no-op and publishes atomically with mode `0600`. Newly hand-typed
paths are verified on disk when probed or bound. Non-interactive runs, missing editor configuration,
non-zero editor exits and validation errors exit `1` without modifying `projects.json`.

Reusing an ID with changed settings, registering the same policy twice under different IDs or
linking a directory to a different project fails with exit `1`. Inspect the stored state before
retrying. See [project management](../guides/manage-projects.md) and the
[registry reference](registry.md).

## Diagnostic options

`status --json` and `doctor --json` print structured reports.

| Option                        | Effect                                                                                        |
| ----------------------------- | --------------------------------------------------------------------------------------------- |
| `--config PATH`               | Verify one absolute path to a project policy and start an independent read-only MCP probe.    |
| `--root PATH`                 | Require the absolute directory to match the policy's canonical root. Requires `--config`.     |
| `--project ID`                | `status` only. Check one registered binding. Mutually exclusive with `--config` and `--root`. |
| `--workspace PATH`            | `status` only. Select a linked project from an absolute directory.                            |
| `--platform opencode`         | Inspect [OpenCode V2 settings](opencode.md).                                                  |
| `--platform codex`            | Inspect a [Codex CLI registration](codex.md). Requires `--client-registration-stdin`.         |
| `--platform claude-code`      | Inspect a [Claude Code MCP file](claude-code.md). Requires `--client-config`.                 |
| `--platform antigravity`      | Inspect an [Antigravity MCP file](antigravity.md). Requires `--client-config`.                |
| `--platform cursor`           | Inspect a [Cursor MCP file](cursor.md). Requires `--client-config`.                           |
| `--platform vscode`           | Inspect a [VS Code MCP file](vscode.md) and report its format. Requires `--client-config`.    |
| `--client-registration-stdin` | Read one Codex `mcp get NAME --json` export from stdin through EOF.                           |
| `--client-config PATH`        | Absolute JSON path. OpenCode and editor-managed VS Code files also accept JSONC.              |
| `--server NAME`               | Select a registration or check the supplied Codex name. Matching is exact.                    |
| `--client-status-stdin`       | Read one Claude Code `system/init` event or OpenCode status snapshot through EOF.             |

Codex requires `--client-registration-stdin` and rejects `--client-config`. Only Claude Code and
OpenCode accept `--client-status-stdin`. Antigravity, Cursor and VS Code reject both stdin flags.
`--server` requires a platform and a nonblank name. Use `--option value` or `--option=value`.
Duplicate options, missing values, unknown flags and extra positional arguments are usage errors.
Diagnostics do not accept access flags.

Use a [JSON policy](../architecture/configuration.md#example-policy) outside the documentation tree.
Diagnostics check for a regular policy file of at most 1 MiB before binding. Relative `docsRoot`
values resolve from the canonical policy file. A missing or conflicting root prevents the probe.
Choose at most one of `--config`, `--project` and `--workspace`. Without a selector, the binding is
`unspecified` and the probe is `untested`, even when an inspected registration specifies a policy.
`pnpm lore status --project project-1` rechecks the stored policy and root. If either is unavailable
or has changed location, the command exits `1` without a probe. It can also inspect one client. The
stored preference, client command arguments and observed probe access are separate facts.

`pnpm lore status --workspace "$HOME/Code/project-2/dashboard/src"` checks a linked checkout or
nested directory using the [resolution rules](../architecture/configuration.md#resolution-contract).
Relative paths, `..` or `.git` components and mixed selectors are usage errors. Missing directories,
ambiguous links and failed verification exit `1` without probing or reporting an inferred ID. A
successful binding reports the project ID and registered mode. The probe itself is always read-only.
See [workspace troubleshooting](../guides/workspace-selection.md#resolve-a-failure).

## Optional product analytics

**On by default when a valid PostHog project token is available.** To opt out before using Lore, run
`lore telemetry disable` first. See [Control product telemetry](../guides/telemetry.md) for storage,
event fields and privacy details.

```sh
lore telemetry disable
lore telemetry status
```

Run `lore telemetry enable` to allow collection again. `disable` and `enable` save a personal
preference across projects and sessions. `status` reads it without creating storage. All three print
the effective state, reason and saved preference without sending events. They require no project,
initialization or prompt. Exit `0` means success, `1` means a storage or operational failure and `2`
means invalid arguments. Restart running
[MCP servers](mcp-compatibility.md#optional-product-analytics) and TUI sessions after changes.

For one command, use `POSTHOG_TELEMETRY=0 lore skill list`. `POSTHOG_TELEMETRY=1` overrides a saved
opt-out. Any other explicit value disables collection. Unset the variable to follow the saved
preference. `DO_NOT_TRACK=1` and Vitest always disable collection.

Source checkouts, local builds and packages without a bundled token send events only if the launch
environment supplies `POSTHOG_PROJECT_TOKEN`. Use a US project's public `phc_` token, never a
personal API key. This variable overrides any packaged destination. An empty or malformed override
disables collection instead of sending events to the packaged destination.

Events go to `https://us.i.posthog.com/batch/`. They include a timestamp, a random per-process ID,
Lore version, operating system, architecture and interface. The CLI reports command and action
labels, outcome, duration, new registrations and links, TUI launches, built-in skill use and failure
categories. The TUI's child processes can inherit the same settings.

Lore excludes raw arguments, queries, paths, project names, document and prompt text, command output
and error details. It requests no person profiles or location enrichment. PostHog receives the
connection's source IP. Lore's PostHog project discards it before storing new events. If you supply
another project's token, that project's IP settings apply. Lore stores no tracking ID or event queue
on disk.

Delivery is best effort. Lore drops excess events and failed batches. A command can wait up to 500
ms for its final request. A delivery failure produces no extra output and does not change the exit
status.

## Results and exit status

By default, the CLI writes human-readable reports to stdout and recovery guidance to stderr. Only
`--client-status-stdin` and `--client-registration-stdin` consume stdin.

### Opt-in JSON output (`--json`)

Supported read-only data commands ([ADR 0018](../../../docs/decisions/0018-cli-json-output.md)) and
diagnostic commands ([ADR 0019](../../../docs/decisions/0019-diagnostic-json-output.md)) accept
`--json` to emit one unstyled UTF-8 JSON object to stdout (with no ANSI color codes, even on an
interactive TTY). For data commands, exit `0` keeps stderr empty and exit `1` or `2` keeps stdout
empty with recovery guidance on stderr. For `status --json` and `doctor --json`, a completed report
with failed checks still writes the sanitized JSON report (`ok: false`) to stdout alongside exit `1`
and recovery advice on stderr, while exit `2` usage errors and aborted runs keep stdout empty.

| Command                                            | JSON payload shape                                                                                                             |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `lore version --json`                              | `{ name, version }`                                                                                                            |
| `lore list ... --json`, `lore adr list ... --json` | `{ docs, returned, totalMatched }`                                                                                             |
| `lore search ... --json`                           | `{ query, results, totalMatchedFiles }`                                                                                        |
| `lore read ... --json`, `lore adr read ... --json` | `{ path, category, frontmatter, content, totalLines, startLine, endLine }`                                                     |
| `lore adr next ... --json`                         | `{ highestNumber, nextNumber, bucketDirectory, suggestedPathPrefix }`                                                          |
| `lore adr template TITLE ... --json`               | `{ number, slug, suggestedPath, bucketDirectory, title, date, status, content }`                                               |
| `lore docs check ... --json`                       | `{ ok, totalDocs, findings, truncated, totals: { errors, warnings } }` _(emitted on exit 0/1 completed audits; no host paths)_ |
| `lore policy template ... --json`                  | `{ suggestedFileName, policy }` _(without `--json`, emits the formatted `lore.config.json` object directly)_                   |
| `lore policy check --config PATH ... --json`       | `{ valid, state, totalDocs, categories, adr, conventionsCount, allowedExtensions, excludedPathsCount }` _(no host paths)_      |
| `lore discovery --json`                            | `{ discovery }`                                                                                                                |
| `lore project list --json`                         | `{ projects: [{ id, readOnly, repositoryCount }] }` _(no workstation paths)_                                                   |
| `lore project show ID --json`                      | `{ id, policyPath, docsRoot, readOnly, repositories }`                                                                         |
| `lore skill list --json`                           | `{ skills: [{ name, summary }] }`                                                                                              |
| `lore skill show NAME ... --json`                  | `{ name, summary, focus, prompt }`                                                                                             |
| `lore skill template NAME ... --json`              | `{ name, format, suggestedFileName, content }`                                                                                 |
| `lore skill progress show ... --json`              | `{ projectId, entries }` _(never creates storage when absent)_                                                                 |
| `lore status [options] --json`                     | `{ command, cli, ok, installation, binding, registry, client, probe, agreement }` _(sanitized facts; emitted on exit 0/1)_     |
| `lore doctor [options] --json`                     | Same as `status --json` plus `{ checks, totals: { PASS, WARN, FAIL } }` _(emitted on exit 0/1)_                                |

Mutating, interactive and shell-script commands (`init`, `edit`, `discovery set`, `project add`,
`project remove`, `link`, `unlink`, `discover`, `skill progress record|remove|clear`, `install`,
`restore`, `tui`, `completion`) reject `--json` with exit `2`.

| Code | Meaning                                                                                        |
| ---- | ---------------------------------------------------------------------------------------------- |
| `0`  | Completed without failures. Warnings can include an unspecified project or unknown connection. |
| `1`  | Operational failure or failed check. Any completed checks remain visible in the report.        |
| `2`  | Invalid command or options. Usage guidance goes to stderr before any target inspection.        |

For example, `pnpm lore status --root "$HOME/Code/project-1/documentation/docs"` exits `2`. Supply
`--config` as well to assert that root. A valid probe reports `MCP probe: available`, five tools and
`Probe mode: read-only`. An observed version mismatch fails the command even if the process
responded. See [troubleshooting](../guides/troubleshooting.md) for partial results and timeouts.
