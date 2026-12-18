# Lore

Lore is a local-first developer knowledge platform by Stale Co. Its goal is to let developers and
their coding tools consult the same project documentation from several repositories. The Markdown
files stay with the project that owns them. Edits land in that checkout for review.

The repository lives under `staleco`. `@staleco/lore` is the package name, independent of repository
ownership; the manifest stays `"private": true` until public package distribution is decided
separately.

**Status: [personal MVP 2](docs/plans/personal-mvp.md) · project onboarding (unreleased).** Register
a project once, then search and read its documentation from any linked checkout. The
[global OpenCode plugin](docs/guides/opencode-adapter.md) is experimental. Automatic selection in
Codex and Antigravity is planned.

## License

Copyright © 2026 Stale Co.

Lore's local core (engine, CLI, MCP server, diagnostics and client adapters) is open source under
the [Apache License 2.0](LICENSE); see [NOTICE](NOTICE) for attribution details. Lore and Stale Co.
trademarks remain reserved. Any future hosted, team or enterprise offerings live separately from
this repository. See [ADR 0012](docs/decisions/0012-open-core-licensing.md).

## Install the CLI for your account

Use the [pinned Node.js 24 and pnpm versions](CONTRIBUTING.md#local-setup) and a trusted, stable
Lore checkout. From its root, preview the link, then apply it if the destination is correct:

```sh
pnpm run install:cli
pnpm run install:cli --apply
```

The installer links `~/.local/bin/lore` to this checkout. Make sure `~/.local/bin` and Node.js 24
are on your shell's `PATH`. In another directory, check the selected command:

```sh
command -v lore
lore version
lore doctor
```

Expect the link under your home directory, the package version and a warning about an unspecified
project. [Register a project](#register-a-project) to check its documentation. Setup leaves shell
profiles and assistant settings alone. See [updates and removal](docs/reference/cli.md#cli-setup)
before moving the checkout. To work without installing, use `pnpm lore` from the checkout root.

## Search, list and read documentation

From a [linked checkout](#register-a-project) (using `--workspace "$PWD"`) or from anywhere by
project ID (`--project atlas`), search, list or read Markdown and ADRs:

```sh
lore search "authentication" --workspace "$PWD"
lore read architecture/overview.md --workspace "$PWD"
lore list --category decisions --status accepted --project atlas
lore adr list --project atlas
lore adr read 4 --project atlas
lore adr next --project atlas
```

Replace `architecture/overview.md` with a path relative to the project's documentation root. The
[document commands](docs/reference/cli.md#document-commands) are strictly read-only. Each invocation
uses the explicit workspace or project you supply, so two terminals can use different projects at
the same time. See the [terminal browsing guide](docs/guides/browse-and-read-docs.md).

For full-screen interactive browsing and a guided onboarding wizard, build the optional Go Charm TUI
once (requires Go matching [`packages/lore-tui/go.mod`](packages/lore-tui/go.mod)):

```sh
pnpm run build:tui
lore tui --workspace "$PWD"
lore tui onboard
```

See the [Charm TUI guide](docs/guides/charm-tui.md) for keybindings, adaptive theming and `--debug`
stderr tracing. Non-TUI commands work without Go.

## Check a client or start a server

The [CLI](docs/reference/cli.md) probes a policy, named project or linked workspace read-only. To
inspect a registration separately:

- [OpenCode](docs/reference/opencode.md): run `pnpm lore status --platform opencode`.
- [Codex CLI](docs/reference/codex.md): pipe one `codex mcp get NAME --json` export into
  `pnpm lore status --platform codex --client-registration-stdin`.
- [Claude Code](docs/reference/claude-code.md): run
  `pnpm lore status --platform claude-code --client-config /example/dashboard/.mcp.json` with an
  absolute path to an existing MCP file.
- [Antigravity](docs/reference/antigravity.md): run
  `pnpm lore status --platform antigravity --client-config /example/dashboard/.agents/mcp_config.json`
  with an absolute path to an existing MCP file.
- [Cursor](docs/reference/cursor.md): run
  `pnpm lore status --platform cursor --client-config /example/dashboard/.cursor/mcp.json` with an
  absolute path to an existing MCP file.
- [VS Code](docs/reference/vscode.md): run
  `pnpm lore status --platform vscode --client-config /example/dashboard/.mcp.json` for a portable
  Copilot file or supply the absolute path to an editor-managed `.vscode/mcp.json`.

Only a client status snapshot can report a connection. See
[troubleshooting](docs/guides/troubleshooting.md) for missing evidence or failed checks.

With an initialized registry and an existing OpenCode configuration directory, preview the
[global read-only plugin](docs/guides/opencode-adapter.md) with `lore install opencode`. To opt in,
use `lore install opencode --experimental --apply` once for your account. Open a linked checkout
with `opencode` and start a fresh conversation. If Lore is missing after the first link, see
[how to check discovery](docs/guides/opencode-adapter.md#check-evidence).

To serve Markdown and look up or number decisions, start the server with an explicit policy:

```sh
node src/mcp/server.ts --config /absolute/path/to/lore.config.json
```

The server waits for JSON-RPC on stdin. Sessions default to read-only. An explicit `--read-write`
launch enables exact edits and controlled file creation or replacement. Follow the
[local walkthrough](docs/guides/local-mcp-server.md) to try a synthetic project.

## Verify a checkout

Use Node.js 24 (see [`.node-version`](.node-version)) and the pnpm version pinned in
[`package.json`](package.json). With those tools on your path, run from the repository root:

```sh
pnpm install --frozen-lockfile
pnpm check
```

The checks cover formatting, linting, strict type checking, the engine, MCP, diagnostics, the
registry and repository boundaries. Run `pnpm test:isolation` to exercise simultaneous projects and
probes. Tests use disposable synthetic projects and require no registrations or credentials. If you
also work on the optional Go Charm TUI package (`packages/lore-tui`), install Go (`1.26.0` or newer)
and run `pnpm run build:tui` and `pnpm --filter @staleco/lore-tui run test:go`.

## Register a project

### Register Lore itself

From the **Lore checkout root**, run these commands with the installed CLI. Skip `lore init` if you
already initialized your [private registry](docs/reference/registry.md).

```sh
lore init
lore project add lore --config "$PWD/lore.config.json" --repo "$PWD"
lore status --workspace "$PWD"
```

Expect `Project: lore`, `Registry binding: verified` and `Probe mode: read-only`. The
[project policy](lore.config.json) serves Markdown under [docs/](docs/README.md) only. Document
paths start there, so omit the `docs/` prefix:

```sh
lore search "0004-ownership.md" --workspace "$PWD"
lore read decisions/0004-ownership.md --workspace "$PWD"
```

These commands check the CLI binding.
[OpenCode discovery](docs/guides/opencode-adapter.md#check-evidence) requires a separate check in
the client.

### Register another project

Start with an
[existing policy and documentation root](docs/guides/local-mcp-server.md#prepare-a-read-only-project).
Initialize your [private registry](docs/reference/registry.md) once. Substitute existing absolute
paths in this example, which shares Atlas documentation with a dashboard checkout:

```sh
lore init
lore project add atlas --config /example/atlas/lore.config.json \
  --repo /example/atlas --repo /example/dashboard
lore project list
lore status --workspace /example/dashboard
```

Expect `atlas` with two links and a read-only probe. If either directory is missing or already
linked to another project, the whole registration fails. Correct the paths and retry.

To [link another checkout](docs/guides/manage-projects.md), run these commands from its root:

```sh
lore link atlas --repo "$PWD"
lore status --workspace "$PWD"
```

Your shell supplies the absolute path. Lore never picks a project from the launch directory alone.
You can also use `lore tui onboard` for a guided interactive wizard,
`lore project remove ID [--unlink]` to remove a registration, or `lore edit` to edit `projects.json`
safely in `VISUAL` or `EDITOR`. From the Lore checkout,
`node src/mcp/server.ts --workspace /example/dashboard` serves Atlas. The server
[binds once at startup](docs/guides/workspace-selection.md).

## Start here

- [Getting started site](site/index.html) — open locally in a browser for a guided first project.
- [Documentation index](docs/README.md) — design, decisions and engineering guidance.
- [Roadmap](docs/plans/roadmap.md) — implementation order and adoption criteria.
- [Contributing](CONTRIBUTING.md) — local workflow and verification commands.
- [Agent instructions](AGENTS.md) — operating rules for coding agents.
- [Security](SECURITY.md) — trust boundaries and private reporting.
- [Changelog](CHANGELOG.md) — changes by release.
