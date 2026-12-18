# Lore

**One local-first knowledge base across every repository.**

[![Status: unreleased](https://img.shields.io/badge/status-unreleased-4f46e5?style=flat-square)](docs/plans/personal-mvp.md)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-2da44e?style=flat-square)](LICENSE)
[![Node.js 24 · Zero Runtime Deps](https://img.shields.io/badge/node-24_%C2%B7_zero_deps-339933?style=flat-square)](package.json)
[![MCP 2025-06-18](https://img.shields.io/badge/MCP-2025--06--18-7c3aed?style=flat-square)](docs/reference/mcp-compatibility.md)
[![Optional TUI: Go 1.26 · Charm v2](https://img.shields.io/badge/TUI-Go_1.26_%C2%B7_Charm_v2-00add8?style=flat-square)](docs/guides/charm-tui.md)

Lore is an open-source, local-first developer knowledge platform by Stale Co. It lets developers and
coding assistants search, read, and maintain one project's Markdown documentation and Architecture
Decision Records (ADRs) from multiple repositories—without cloud sync, copied docs, background
daemons, or manual MCP switching.

[Why Lore](#why-lore) · [What works today](#what-works-today) · [Quick start](#quick-start) ·
[Client compatibility](#client-compatibility) · [Architecture](#architecture) ·
[Contributing](#contributing-and-verification)

---

## Why Lore

Multi-repo teams usually keep architecture docs and ADRs in one repository while developers work in
several others. Copying docs causes drift, cloud wikis pull context out of Git, and hardcoded MCP
configs force manual switching between projects.

Lore solves this with four strict design guarantees:

- **Source-repo ownership.** Markdown files stay in the repository that owns them. There is no
  background service, synced copy, or external database—edits land directly in the source working
  tree for normal Git review.
- **Multi-repo linking, zero cross-project bleed.** Register a project's `lore.config.json` once in
  a private developer registry (`~/.config/lore/projects.json`, mode `0600`) and link every checkout
  that shares its docs. Every CLI call and MCP session binds explicitly at startup—never by guessing
  from a launch directory or switching mid-session.
- **Confined and read-only by default.** Every document operation runs through a confined filesystem
  layer that rejects symlinks, path traversal, and oversized files, and never invokes Git or a
  shell. MCP sessions expose five read-only tools by default; writes (`edit_doc`, `write_doc`) stay
  hidden and rejected unless both the registration (`readOnly: false`) and the launch flag
  (`--read-write`) opt in.
- **Zero-dependency TypeScript core + optional Go TUI.** The engine, registry, diagnostics, CLI, and
  stdio MCP server run directly on Node.js 24 native TypeScript with zero runtime dependencies and
  [14 documented ADRs](docs/decisions/README.md). An optional Go Charm v2 TUI (`packages/lore-tui`)
  runs strictly as an external read-only stdio MCP client.

## What works today

**Current stage:** [Personal MVP 2 — project onboarding (unreleased)](docs/plans/personal-mvp.md).
See the full [features map](docs/reference/features.md) for planned and proposed capabilities.

| Area                                        | Status                   | Summary                                                                                                                      | Reference                                                      |
| ------------------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Document engine & confinement               | Implemented (unreleased) | Policy-bounded discovery, frontmatter parsing, literal search, ranged reads, ADR lookup/numbering, and staged atomic writes. | [Document engine](docs/architecture/document-engine.md)        |
| Local stdio MCP server                      | Implemented (unreleased) | JSON-RPC 2.0 (`2025-06-18` / `2025-03-26` / `2024-11-05`), explicit startup binding, 5 read-only tools, dual-consent writes. | [MCP contract](docs/reference/mcp-compatibility.md)            |
| Read-only CLI & ADR tools                   | Implemented (unreleased) | `lore search`, `read`, `list`, and `adr list/read/next` scoped by `--workspace` or `--project` across concurrent terminals.  | [CLI reference](docs/reference/cli.md#document-commands)       |
| Developer registry & linking                | Implemented (unreleased) | Atomic, lock-serialized `projects.json` management (`init`, `project add/list/show/remove`, `link`, `unlink`, `edit`).       | [Registry format](docs/reference/registry.md)                  |
| Diagnostics & client inspectors             | Implemented (unreleased) | Independent read-only MCP probes (`status`, `doctor`) and registration inspectors for six coding assistants.                 | [Diagnostics](docs/architecture/diagnostics.md)                |
| Optional Charm TUI & wizard                 | Implemented (unreleased) | Full-screen Go Charm v2 docs browser (`lore tui`) and interactive `Huh` onboarding wizard (`lore tui onboard`).              | [Charm TUI guide](docs/guides/charm-tui.md)                    |
| OpenCode V2 global plugin                   | Experimental             | Account-wide read-only plugin (`--experimental --apply`); single-project and two-project concurrent live reads passed.       | [OpenCode adapter guide](docs/guides/opencode-adapter.md)      |
| Codex, Claude, Antigravity, Cursor, VS Code | Inspection only          | Read-only registration inspection implemented (level 2); automatic adapters paused pending live client verification.         | [Client compatibility](docs/reference/client-compatibility.md) |

## Quick start

**Prerequisites:** Node.js 24 (pinned in [`.node-version`](.node-version)) and pnpm (pinned in
[`package.json`](package.json)). Go (`1.26.0`+, see
[`packages/lore-tui/go.mod`](packages/lore-tui/go.mod)) is optional and only needed for the
interactive TUI.

### Install the CLI

From a trusted Lore checkout root, install dependencies, preview the per-user link, and apply it if
the destination looks right:

```sh
pnpm install --frozen-lockfile
pnpm run install:cli
pnpm run install:cli --apply
```

This links `~/.local/bin/lore` to the checkout without modifying shell profiles or assistant
settings. Make sure `~/.local/bin` and Node.js 24 are on your `PATH`, then verify from another
directory:

```sh
command -v lore
lore version
lore doctor
```

Expect the link path, package version, and a warning that no project is specified yet. To try Lore
without installing, substitute `pnpm lore` from the checkout root. See
[CLI setup and removal](docs/reference/cli.md#cli-setup) before moving or removing the checkout.

### Register a project

#### Try Lore on its own docs

From the **Lore checkout root**, initialize your private registry (skip `lore init` if already
initialized) and register Lore itself:

```sh
lore init
lore project add lore --config "$PWD/lore.config.json" --repo "$PWD"
lore status --workspace "$PWD"
```

Expect `Project: lore`, `Registry binding: verified`, and `Probe mode: read-only`. Lore's
[policy](lore.config.json) serves Markdown under [`docs/`](docs/README.md) only, so paths omit the
`docs/` prefix:

```sh
lore search "0004-ownership.md" --workspace "$PWD"
lore read decisions/0004-ownership.md --workspace "$PWD"
```

#### Link a multi-repo project

Given an
[existing policy and docs root](docs/guides/local-mcp-server.md#prepare-a-read-only-project),
register one project and link every checkout that shares it in a single atomic batch (substitute
your absolute paths):

```sh
lore project add atlas --config /example/atlas/lore.config.json \
  --repo /example/atlas --repo /example/dashboard
lore project list
lore status --workspace /example/dashboard
```

If any directory is missing or already linked to another project, the whole batch fails safely with
no partial writes. Link additional checkouts later from their root with
`lore link atlas --repo "$PWD"`, edit `projects.json` safely in `$VISUAL`/`$EDITOR` with
`lore edit`, remove a registration with `lore project remove ID [--unlink]`, or use
`lore tui onboard` for a guided wizard. See [Manage projects](docs/guides/manage-projects.md).

### Browse, search, and read

Document commands are strictly read-only and bound per invocation, so two terminals can query
different projects at the same time using `--workspace "$PWD"` or `--project <id>`:

```sh
lore search "authentication" --workspace "$PWD"
lore read architecture/overview.md --workspace "$PWD"
lore list --category decisions --status accepted --project atlas
lore adr list --project atlas
lore adr read 4 --project atlas
lore adr next --project atlas
```

See the [terminal browsing guide](docs/guides/browse-and-read-docs.md). For full-screen interactive
browsing and onboarding, build the optional Go Charm TUI once:

```sh
pnpm run build:tui
lore tui --workspace "$PWD"
lore tui onboard
```

Non-TUI commands work without Go. See the [Charm TUI guide](docs/guides/charm-tui.md) for
keybindings, adaptive themes, and `--debug` stderr tracing.

### Start the MCP server directly

To connect an MCP client directly over stdio JSON-RPC, launch the server with an explicit policy or
linked workspace:

```sh
node src/mcp/server.ts --config /absolute/path/to/lore.config.json
node src/mcp/server.ts --workspace /example/dashboard
```

The server binds once at startup and defaults to read-only. Passing `--read-write` (alongside a
writable registration when using `--workspace`) enables `edit_doc` and `write_doc`. Follow the
[local MCP walkthrough](docs/guides/local-mcp-server.md) to try a synthetic project.

## Client compatibility

**No client has verified support yet.** Diagnostics report installation, registration, independent
read-only MCP probes, and client-confirmed connections as separate facts—never guessing from a
static file alone.

| Client                                       | Readiness                 | What works today                                                                                           | Next gate                                |
| -------------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| [OpenCode V2](docs/reference/opencode.md)    | Level 4 · Experimental    | Global read-only plugin; `lore status --platform opencode`; single-project & concurrent live reads passed. | Delayed until upgraded hardware          |
| [Codex CLI](docs/reference/codex.md)         | Level 2 · Inspection only | Pipe `codex mcp get NAME --json` into `lore status --platform codex --client-registration-stdin`.          | Pre-launch isolation & directory changes |
| [Claude Code](docs/reference/claude-code.md) | Level 2 · Inspection only | Inspect `.mcp.json` and optional `system/init` snapshot via `--client-config` / `--client-status-stdin`.   | Worktree scope & restoration             |
| [Antigravity](docs/reference/antigravity.md) | Level 2 · Inspection only | Inspect `.agents/mcp_config.json` literal launch arguments via `--client-config`.                          | Session-scoped MCP & folder-set binding  |
| [Cursor](docs/reference/cursor.md)           | Level 2 · Inspection only | Inspect `.cursor/mcp.json` via `--client-config` without expanding env files or variables.                 | Multi-root binding & unload              |
| [VS Code](docs/reference/vscode.md)          | Level 2 · Inspection only | Inspect portable `.mcp.json` or editor-managed `.vscode/mcp.json` via `--client-config`.                   | Forwarding & host isolation              |

To try the experimental read-only OpenCode global plugin (requires an initialized registry and an
existing OpenCode config directory):

```sh
lore install opencode                        # dry-run preview
lore install opencode --experimental --apply # opt-in account install
```

Then open a linked checkout with `opencode` and start a fresh conversation. See the
[OpenCode adapter guide](docs/guides/opencode-adapter.md),
[client compatibility evidence](docs/reference/client-compatibility.md), and
[troubleshooting](docs/guides/troubleshooting.md) for details and rollback steps.

## Architecture

Lore runs as a single local process per command or MCP session—no daemon, no cache database, and no
cross-session global state.

```text
CLI commands ───┬── diagnostics & client adapters
                ├── developer registry (~/.config/lore/projects.json)
                └──▶ bound document engine ──▶ confined filesystem ──▶ Markdown
                               ▲        ▲
Go Charm TUI ───┬──▶ stdio MCP ┘        │ immutable session
MCP clients  ───┘                       │
                               project resolution
                                /              \
                       developer binding    project policy
```

### Repository layout

| Path                 | Responsibility                                                                                     |
| -------------------- | -------------------------------------------------------------------------------------------------- |
| `src/core/`          | Discovery, frontmatter, search, ADR operations, and document mutations                             |
| `src/filesystem/`    | Confined document I/O, canonical paths, symlink/traversal rejection, caps                          |
| `src/policy/`        | Project `lore.config.json` validation and policy-relative path resolution                          |
| `src/configuration/` | Bounded developer JSON parsing with duplicate-key rejection                                        |
| `src/projects/`      | Repository identity verification and immutable session creation                                    |
| `src/registry/`      | Private mode-`0600` registry storage, locking, and atomic batch updates                            |
| `src/mcp/`           | Line-delimited JSON-RPC 2.0 framing, protocol negotiation, and tool dispatch                       |
| `src/cli/`           | Command parsing, human-readable output, and exit-code contracts (`0`/`1`/`2`)                      |
| `src/diagnostics/`   | Read-only MCP probes and sanitized availability evidence                                           |
| `src/clients/`       | Platform-specific registration inspectors and OpenCode plugin management                           |
| `packages/lore-tui/` | Optional Go Charm v2 interactive TUI (`Bubble Tea`, `Huh`, `Glamour`, `Log`)                       |
| `site/`              | Astro documentation site rendering flagship pages and `docs/` ([`site/README.md`](site/README.md)) |
| `docs/`              | Architecture specs, [14 ADRs](docs/decisions/README.md), guides, and roadmap                       |

See the [architecture overview](docs/architecture/overview.md),
[configuration and ownership](docs/architecture/configuration.md), and
[security and isolation](docs/architecture/security-and-isolation.md).

## Contributing and verification

All automated tests run against disposable synthetic projects—no real documents, workstation
registrations, or credentials are required.

```sh
pnpm install --frozen-lockfile
pnpm check            # Biome format/lint, strict TypeScript typecheck, and Vitest suites
pnpm test:isolation   # Concurrent multi-project sessions and independent probes
```

If you also work on the optional Go Charm TUI (`packages/lore-tui`), install Go (`1.26.0`+) and run:

```sh
pnpm run build:tui
pnpm --filter @staleco/lore-tui run test:go
```

### Explore the docs

- [Documentation site](site/README.md) — run `pnpm run docs:dev` to browse flagship pages and
  rendered `docs/` locally.
- [Documentation index](docs/README.md) — full map of architecture, guides, and contracts.
- [Architecture decision records](docs/decisions/README.md) — design rationale and trade-offs.
- [Roadmap](docs/plans/roadmap.md) — milestones, client verification gates, and adoption criteria.
- [Contributing guide](CONTRIBUTING.md) — local workflow, test suites, and CI checks.
- [Agent instructions](AGENTS.md) — operating rules and approval boundaries for coding agents.
- [Security policy](SECURITY.md) — trust boundaries and private vulnerability reporting.
- [Changelog](CHANGELOG.md) — release history generated from Conventional Commits.

## License and packaging

Copyright © 2026 Stale Co.

Lore's local core (engine, CLI, MCP server, diagnostics, client adapters, and optional TUI) is open
source under the [Apache License 2.0](LICENSE); see [NOTICE](NOTICE) for attribution details. Lore
and Stale Co. trademarks remain reserved. Any future hosted, team, or enterprise offerings live in
separate repositories. See [ADR 0012](docs/decisions/0012-open-core-licensing.md).

This repository lives under `staleco`. `@staleco/lore` is the package name, independent of
repository ownership; the manifest stays `"private": true` until public package distribution is
decided separately under [ADR 0007](docs/decisions/0007-releases.md).
