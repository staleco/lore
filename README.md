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

[![Version: v0.1.0](https://img.shields.io/badge/version-v0.1.0-2653d6?style=for-the-badge)](CHANGELOG.md)
[![Node.js 24 · Zero Deps](https://img.shields.io/badge/node_24-zero_deps-1d7a52?style=for-the-badge&logo=nodedotjs&logoColor=white)](package.json)
[![MCP 2025-06-18](https://img.shields.io/badge/MCP-2025--06--18-7a56b8?style=for-the-badge)](docs/reference/mcp-compatibility.md)
[![Charm TUI · Go 1.26](https://img.shields.io/badge/Charm_TUI-Go_1.26-d65c8a?style=for-the-badge&logo=go&logoColor=white)](docs/guides/charm-tui.md)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-141726?style=for-the-badge)](LICENSE)

<p>
	<strong>Share each project's Markdown docs and ADRs across its repositories</strong><br>
	without cloud sync, copied files, background daemons, or manual MCP switching.
</p>

<p>
	<a href="#quick-start"><strong>Quick Start</strong></a> ·
	<a href="#highlights">Highlights</a> ·
	<a href="#architecture">Architecture</a> ·
	<a href="#client-compatibility">Clients</a> ·
	<a href="docs/README.md">Docs</a> ·
	<a href="docs/plans/roadmap.md">Roadmap</a>
</p>

</div>

---

## Highlights

<table>
<tr>
<td width="50%" valign="top">

### Source-repo owned

Markdown and `lore.config.json` stay in the repository that owns them. Edits land directly in your
working tree for normal Git review—never synced to a cloud service or hidden cache.

</td>
<td width="50%" valign="top">

### Multi-repo linking

Register a policy once in private `~/.config/lore/projects.json` (mode `0600`) and link checkouts
atomically. Sessions bind once at startup and never guess or switch mid-run.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### Confined & read-only by default

Rejects symlinks, traversal, and oversized files; never runs Git or a shell. MCP exposes 5 read-only
tools and 3 enablement prompts unless both the registry and `--read-write` opt in.

</td>
<td width="50%" valign="top">

### Zero-dep core + Charm TUI

Runs natively on Node.js 24 TypeScript (`lore search`, `read`, `list`, `adr`, `docs check`,
`policy`, `skill`, `status`, `doctor`, `completion`). Add the optional Go Charm v2 TUI (`lore tui`)
for full-screen docs, ADRs, audits, skills, and onboarding.

</td>
</tr>
</table>

<a id="install-the-cli"></a> <a id="try-lore-on-its-own-docs"></a>

## Quick start

Install Lore **once per Mac account**. Register each set of docs once, then link the repositories
that use it. Your private `~/.config/lore/projects.json` remembers which folders belong to which
project. The policy and Markdown stay in the repository that owns them.

### 1. Install the command

On macOS, clone this repository to a permanent folder such as `~/Code/lore` if you haven't already.
Open Terminal there. The installer links to this checkout. Use [Node.js 24.20.0](.node-version) and
[pnpm 12.5.1](package.json). The [npm package](docs/plans/npm-distribution.md) is planned.

```sh
pnpm install --frozen-lockfile
pnpm run install:cli
```

Review the preview, then install and check the command:

```sh
pnpm run install:cli --apply
command -v lore
lore version
```

Expect the path to `~/.local/bin/lore` and the package version. If your shell can't find it,
[check your PATH](docs/guides/troubleshooting.md#command-not-found).

### 2. Set up your first project

Already have several repositories? Go straight to the
[two-project walkthrough](docs/guides/manage-projects.md) or
[create the files by hand](docs/guides/registry-design.md). For a first read from a new folder, use
the development checkout:

```sh
mkdir -p "$HOME/Code/project-1/documentation"
cd "$HOME/Code/project-1/documentation" && lore init
```

Check that you're in `documentation/`. `lore init` creates a missing `lore.config.json`, `docs/` and
your private registry. Review `excludedPaths` in the policy. Create `docs/hello.md` in a text editor
with the line `Hello from Project 1`.

**Tagged `v0.1.0`:** `lore init` only initializes the registry.
[Create the project files manually](docs/guides/registry-design.md#create-the-project-files) and
skip `lore policy check`. Both checkouts can report `0.1.0`.

### 3. Register and read

From `project-1/documentation/`, run:

```sh
lore policy check --config "$PWD/lore.config.json"
lore project add project-1 --config "$PWD/lore.config.json" --repo "$PWD"
lore status --workspace "$PWD"
lore read hello.md --workspace "$PWD"
```

Expect `Project: project-1` and `Hello from Project 1`. From anywhere,
`lore read hello.md --project project-1` reads the same file. Next,
[add the other repositories and Project 2](docs/guides/manage-projects.md) and
[switch between them](docs/guides/workspace-selection.md). You can also try Lore's own
[docs](docs/README.md): from the Lore checkout run
`lore project add lore --config "$PWD/lore.config.json" --repo "$PWD"` and
`lore read README.md --project lore`.

### 4. Connect an AI assistant (optional)

Follow the [MCP walkthrough](docs/guides/local-mcp-server.md) to choose a client setup and verify
which project's `hello.md` your assistant reads. The client starts Lore for you.

<details>
<summary><strong>More workflows — multi-repo, skills, and Charm TUI</strong></summary>

```sh
# Preview a custom policy or audit docs offline (read-only)
lore policy template --docs-root ./manual --bucket-size 25
lore policy check --config "$PWD/lore.config.json"
lore docs check --config "$PWD/lore.config.json" --errors-only

# Link multiple checkouts to one project policy
lore link project-1 --repo "$HOME/Code/project-1/frontend" --repo "$HOME/Code/project-1/backend"
lore adr list --status accepted --project project-1
lore adr template "Use retry queue" --project project-1

# Static shell completions (zsh, bash, fish)
source <(lore completion zsh)

# Portable read-only onboarding, learning, and decision-aware review prompts
lore skill show review --workspace "$PWD" --focus staged
lore skill template review --format slash-command

# From the Lore checkout: optional Go Charm v2 TUI (requires Go 1.26+)
pnpm run build:tui
lore tui --project project-1   # views: 1 Docs · 2 ADRs · 3 Overview · 4 Skills
lore tui onboard
```

See [Manage projects](docs/guides/manage-projects.md),
[Browse & read](docs/guides/browse-and-read-docs.md), [Charm TUI](docs/guides/charm-tui.md), and
[manual MCP protocol test](docs/guides/local-mcp-server.md#prepare-a-read-only-project).

</details>

## Architecture

<div align="center">
	<picture>
		<source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme-architecture-dark.svg">
		<source
			media="(prefers-color-scheme: light)"
			srcset="docs/assets/readme-architecture-light.svg"
		>
		<img
			alt="Lore architecture: CLI, Charm TUI, and MCP clients connect to an immutable bound stdio session and confined filesystem over source-repo Markdown"
			src="docs/assets/readme-architecture-light.svg"
			width="960"
		>
	</picture>
</div>

<br>

One local process per command or MCP session—no daemon, database, or shared project state. See
[Architecture overview](docs/architecture/overview.md),
[Configuration & ownership](docs/architecture/configuration.md),
[Security & isolation](docs/architecture/security-and-isolation.md), and
[ADRs](docs/decisions/README.md).

## Client compatibility

> **No client has verified support yet.** Diagnostics report installation, registration, independent
> read-only probes, and confirmed client connections separately. See
> [Client compatibility](docs/reference/client-compatibility.md) and the
> [OpenCode guide](docs/guides/opencode-adapter.md).

| Client                                                                                                                                                                                                        | Readiness                                                                                   | Surface                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| [OpenCode V2](docs/reference/opencode.md)                                                                                                                                                                     | ![Experimental](https://img.shields.io/badge/Level_4-Experimental-c9831a?style=flat-square) | Global read-only plugin (`lore install opencode --experimental --apply`) |
| [Codex CLI](docs/reference/codex.md) · [Claude Code](docs/reference/claude-code.md) · [Antigravity](docs/reference/antigravity.md) · [Cursor](docs/reference/cursor.md) · [VS Code](docs/reference/vscode.md) | ![Inspection](https://img.shields.io/badge/Level_2-Inspection-2653d6?style=flat-square)     | Read-only registration inspection via `lore status --platform <name>`    |

---

<div align="center">

Run `pnpm check` and `pnpm run test:go` locally against disposable synthetic fixtures—no real docs
or workstation registrations required.

[Docs Index](docs/README.md) · [Features Map](docs/reference/features.md) ·
[Astro Site](site/README.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) ·
[Changelog](CHANGELOG.md)

<sub>Copyright © 2026 Stale Co. · Local core licensed under <a href="LICENSE">Apache-2.0</a>
(<a href="NOTICE">NOTICE</a>, <a href="docs/decisions/0012-open-core-licensing.md">ADR 0012</a>) ·
<code>@staleco/lore</code> remains <code>"private": true</code> under
<a href="docs/decisions/0007-releases.md">ADR 0007</a>.</sub>

</div>
