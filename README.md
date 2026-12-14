# Lore

Lore is a local-first developer knowledge platform by Stale Co. Its goal is to let developers and
their coding tools consult the same project documentation from several repositories. The Markdown
files stay with the project that owns them. Edits land in that checkout for review.

The repository currently lives under `jazicorn`, with a future move to `stale-co` planned.
`@stale-co/lore` is the private package name, independent of the GitHub owner.

**Status: local stdio MCP server, client diagnostics and OpenCode adapter preview (unreleased).**
From the checkout root with Node.js 24 and the pinned pnpm version, check the installation and
optionally probe a project:

```sh
pnpm lore version
pnpm lore status
pnpm lore doctor --config /absolute/path/to/lore.config.json
```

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

With an initialized registry and an existing OpenCode configuration directory, use
`pnpm lore install opencode` to [preview the read-only adapter](docs/guides/opencode-adapter.md).
The [disposable harness](docs/guides/verify-opencode.md#run-the-synthetic-check) exercises the
candidate with a simulated host. All [six clients](docs/reference/client-compatibility.md) still
require [live verification](docs/plans/client-verification.md) before installation.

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
probes. Tests use disposable synthetic projects and require no registrations or credentials.

## Register a project

To reuse a verified policy by name, initialize a [private registry](docs/reference/registry.md) and
substitute your absolute project paths:

```sh
pnpm lore init
pnpm lore project add atlas --config /example/atlas/lore.config.json
pnpm lore link atlas --repo /example/dashboard
pnpm lore status --project atlas
```

[Linking repositories](docs/guides/manage-projects.md) updates only the developer registry. To
[select the project by workspace](docs/guides/workspace-selection.md), supply the checkout or an
existing directory inside it:

```sh
pnpm lore status --workspace /example/dashboard/src
node src/mcp/server.ts --workspace /example/dashboard/src
```

The server binds once at startup. Lore never selects a project from the launch directory alone.

## Start here

- [Documentation index](docs/README.md) — design, decisions and engineering guidance.
- [Roadmap](docs/plans/roadmap.md) — implementation order and adoption criteria.
- [Contributing](CONTRIBUTING.md) — local workflow and verification commands.
- [Agent instructions](AGENTS.md) — operating rules for coding agents.
- [Security](SECURITY.md) — trust boundaries and private reporting.
- [Changelog](CHANGELOG.md) — changes by release.
