<div align="center">

<picture>
	<source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme-banner-dark.svg">
	<source media="(prefers-color-scheme: light)" srcset="docs/assets/readme-banner-light.svg">
	<img
		alt="Lore — One local-first knowledge base across every repository"
		src="docs/assets/readme-banner-light.svg"
		width="960"
	>
</picture>

<br>

[![Status: unreleased](https://img.shields.io/badge/status-unreleased-2653d6?style=flat-square)](docs/plans/roadmap.md)
[![Node.js 24 · Zero Deps](https://img.shields.io/badge/node-24_%C2%B7_zero_deps-1d7a52?style=flat-square)](package.json)
[![MCP 2025-06-18](https://img.shields.io/badge/MCP-2025--06--18-7a56b8?style=flat-square)](docs/reference/mcp-compatibility.md)
[![Optional TUI: Go 1.26 · Charm v2](https://img.shields.io/badge/TUI-Go_1.26_%C2%B7_Charm_v2-d65c8a?style=flat-square)](docs/guides/charm-tui.md)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-141726?style=flat-square)](LICENSE)

Search, read, and maintain one project's Markdown docs and ADRs across every checkout—without cloud
sync, copied files, background daemons, or manual MCP switching.

[Quick Start](#quick-start) · [Guarantees](#guarantees) · [What Works Today](#what-works-today) ·
[Clients](#client-compatibility) · [Architecture](#architecture) · [Contributing](#contributing)

</div>

---

## Guarantees

- **Source-repo ownership** — Markdown stays in the repo that owns it; edits land directly in the
  working tree for normal Git review.
- **Explicit multi-repo linking** — Register `lore.config.json` once in
  `~/.config/lore/projects.json` (mode `0600`) and link checkouts explicitly; sessions never guess
  or switch mid-run.
- **Confined and read-only by default** — Rejects symlinks, traversal, and oversized files; MCP
  exposes 5 read-only tools unless both the registry (`readOnly: false`) and `--read-write` opt in.
- **Zero-dependency core + optional Go TUI** — Runs natively on Node.js 24 TypeScript (backed by
  [documented ADRs](docs/decisions/README.md)); the optional Go Charm v2 TUI runs strictly as an
  external read-only stdio MCP client.

## Quick start

**Prerequisites:** Node.js 24 ([`.node-version`](.node-version)) and pnpm
([`package.json`](package.json)). Go (`1.26.0`+) is optional for `lore tui`.

### Try Lore on its own docs

From the Lore checkout root, install dependencies, optionally link `~/.local/bin/lore` (or use
`pnpm lore`), initialize your private registry, and query Lore's own [`docs/`](docs/README.md):

```sh
pnpm install --frozen-lockfile
pnpm run install:cli --apply   # preview first without --apply
lore init
lore project add lore --config "$PWD/lore.config.json" --repo "$PWD"
lore status --workspace "$PWD"
lore search "0004-ownership.md" --workspace "$PWD"
lore read decisions/0004-ownership.md --workspace "$PWD"
```

<details>
<summary><strong>Link a multi-repo project</strong></summary>

Register one `lore.config.json` and link every checkout that shares it in a single atomic batch:

```sh
lore project add atlas --config /example/atlas/lore.config.json \
  --repo /example/atlas --repo /example/dashboard
lore status --workspace /example/dashboard
lore list --category decisions --status accepted --project atlas
lore adr read 4 --project atlas
```

See [Manage projects](docs/guides/manage-projects.md) and
[Browse, search, and read](docs/guides/browse-and-read-docs.md).

</details>

<details>
<summary><strong>Launch the optional Go Charm TUI</strong></summary>

Build once (requires Go `1.26.0`+ per [`packages/lore-tui/go.mod`](packages/lore-tui/go.mod)) to
browse docs or run the interactive onboarding wizard:

```sh
pnpm run build:tui
lore tui --workspace "$PWD"
lore tui onboard
```

See the [Charm TUI guide](docs/guides/charm-tui.md).

</details>

<details>
<summary><strong>Start the stdio MCP server directly</strong></summary>

Bind once at startup with an explicit policy or linked workspace (defaults to read-only; add
`--read-write` alongside a writable registration to enable `edit_doc` and `write_doc`):

```sh
node src/mcp/server.ts --config /absolute/path/to/lore.config.json
node src/mcp/server.ts --workspace /example/dashboard
```

See the [local MCP walkthrough](docs/guides/local-mcp-server.md).

</details>

## What works today

**Status:** Unreleased (active development). See the [roadmap](docs/plans/roadmap.md) and
[features map](docs/reference/features.md) for milestones and planned capabilities.

| Capability                 | Status                   | Highlights                                                                               | Reference                                                |
| -------------------------- | ------------------------ | ---------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Document engine            | Implemented (unreleased) | Policy-bounded discovery, frontmatter, search, ADR helpers, writes.                      | [Document engine](docs/architecture/document-engine.md)  |
| Local stdio MCP server     | Implemented (unreleased) | JSON-RPC 2.0 (`2025-06-18`), explicit binding, 5 read-only tools & 3 enablement prompts. | [MCP contract](docs/reference/mcp-compatibility.md)      |
| Read-only CLI & skills     | Implemented (unreleased) | `search`, `read`, `list`, `adr list/read/next`, `skill list/show` per checkout.          | [CLI reference](docs/reference/cli.md#document-commands) |
| Private registry & linking | Implemented (unreleased) | Mode-`0600` locked `projects.json` (`init`, `project`, `link`, `edit`, `discover`).      | [Registry format](docs/reference/registry.md)            |
| Diagnostics & inspectors   | Implemented (unreleased) | Independent MCP probes (`status`, `doctor`) across 6 clients.                            | [Diagnostics](docs/architecture/diagnostics.md)          |
| Optional Go Charm TUI      | Implemented (unreleased) | Full-screen docs/ADR/skills browser (`lore tui`) and wizard (`lore tui onboard`).        | [Charm TUI guide](docs/guides/charm-tui.md)              |

## Client compatibility

> [!NOTE] **No client has verified support yet.** Diagnostics report installation, registration,
> independent read-only probes, and client-confirmed connections separately—never guessing from a
> static file.

| Client                                       | Readiness                 | Supported inspection / adapter                                       |
| -------------------------------------------- | ------------------------- | -------------------------------------------------------------------- |
| [OpenCode V2](docs/reference/opencode.md)    | Level 4 · Experimental    | Global read-only plugin; single & concurrent live reads passed.      |
| [Codex CLI](docs/reference/codex.md)         | Level 2 · Inspection only | `lore status --platform codex --client-registration-stdin`           |
| [Claude Code](docs/reference/claude-code.md) | Level 2 · Inspection only | `.mcp.json` and optional `system/init` via `--client-config` / stdin |
| [Antigravity](docs/reference/antigravity.md) | Level 2 · Inspection only | `.agents/mcp_config.json` literal args via `--client-config`         |
| [Cursor](docs/reference/cursor.md)           | Level 2 · Inspection only | `.cursor/mcp.json` via `--client-config`                             |
| [VS Code](docs/reference/vscode.md)          | Level 2 · Inspection only | `.mcp.json` or `.vscode/mcp.json` via `--client-config`              |

<details>
<summary><strong>Try the experimental OpenCode global plugin</strong></summary>

```sh
lore install opencode                        # dry-run preview
lore install opencode --experimental --apply # opt-in account install
```

See the [OpenCode adapter guide](docs/guides/opencode-adapter.md),
[client compatibility evidence](docs/reference/client-compatibility.md), and
[troubleshooting](docs/guides/troubleshooting.md).

</details>

## Architecture

Lore runs as a single local process per command or MCP session—no daemon, cache database, or global
project state.

```mermaid
flowchart LR
  CLI["CLI commands"] --> Diag["Diagnostics & client adapters"]
  CLI --> Reg["Private registry (~/.config/lore/projects.json)"]
  CLI --> Engine["Bound document engine"]
  TUI["Go Charm TUI"] --> MCP["Stdio MCP server"]
  Clients["MCP clients"] --> MCP
  MCP --> Engine
  Reg --> Session["Immutable project session"]
  Policy["Project lore.config.json"] --> Session
  Session --> Engine
  Engine --> FS["Confined filesystem"] --> Docs["Source-repo Markdown"]
```

<details>
<summary><strong>Repository layout</strong></summary>

| Path                 | Responsibility                                                                            |
| -------------------- | ----------------------------------------------------------------------------------------- |
| `src/core/`          | Discovery, frontmatter, search, ADR helpers, and staged document writes                   |
| `src/filesystem/`    | Confined I/O, canonical paths, symlink/traversal rejection, and size caps                 |
| `src/policy/`        | Project `lore.config.json` validation and policy-relative path resolution                 |
| `src/configuration/` | Bounded developer JSON parsing with duplicate-key rejection                               |
| `src/projects/`      | Repository identity verification and immutable session creation                           |
| `src/registry/`      | Private mode-`0600` registry storage, locking, and atomic batch updates                   |
| `src/mcp/`           | Line-delimited JSON-RPC 2.0 framing, protocol negotiation, and tool dispatch              |
| `src/cli/`           | Command parsing, output streams, and exit-code contracts (`0`/`1`/`2`)                    |
| `src/diagnostics/`   | Read-only MCP probes and sanitized availability evidence                                  |
| `src/clients/`       | Platform-specific registration inspectors and OpenCode plugin management                  |
| `packages/lore-tui/` | Optional Go Charm v2 TUI (`Bubble Tea`, `Huh`, `Glamour`, `Log`)                          |
| `site/`              | Astro docs site rendering flagship pages and `docs/` ([`site/README.md`](site/README.md)) |
| `docs/`              | Architecture specs, [ADRs](docs/decisions/README.md), guides, and roadmap                 |

</details>

See [Architecture overview](docs/architecture/overview.md),
[Configuration & ownership](docs/architecture/configuration.md), and
[Security & isolation](docs/architecture/security-and-isolation.md).

## Contributing

All automated tests run against disposable synthetic fixtures—no real docs, workstation
registrations, or credentials are needed:

```sh
pnpm install --frozen-lockfile
pnpm check            # Biome format/lint, strict TypeScript typecheck, and Vitest suites
pnpm test:isolation   # Concurrent multi-project sessions and independent probes
```

- **Docs:** [Documentation index](docs/README.md) · [Astro docs site](site/README.md)
  (`pnpm run docs:dev`) · [ADRs](docs/decisions/README.md) · [Roadmap](docs/plans/roadmap.md)
- **Project:** [Contributing guide](CONTRIBUTING.md) · [Agent instructions](AGENTS.md) ·
  [Security policy](SECURITY.md) · [Changelog](CHANGELOG.md)

## License

Copyright © 2026 Stale Co. Lore's local core is open source under the [Apache License 2.0](LICENSE)
(see [NOTICE](NOTICE) and [ADR 0012](docs/decisions/0012-open-core-licensing.md)). Lore and Stale
Co. trademarks remain reserved. `@staleco/lore` stays `"private": true` until public distribution is
decided under [ADR 0007](docs/decisions/0007-releases.md).
