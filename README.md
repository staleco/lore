# Lore

Lore is a local-first developer knowledge platform by Stale Co. Its goal is to let developers and
their coding tools consult the same project documentation from several repositories. The Markdown
files stay with the project that owns them. Edits land in that checkout for review.

The repository currently lives under `jazicorn`, with a future move to `stale-co` planned.
`@stale-co/lore` is the private package name, independent of the GitHub owner.

**Status: CLI diagnostics and local stdio MCP server (unreleased).** From the checkout root with
Node.js 24 and the pinned pnpm version, check the installation and optionally probe a project:

```sh
pnpm lore version
pnpm lore status
pnpm lore doctor --config /absolute/path/to/lore.config.json
```

The [CLI](docs/reference/cli.md) probes only the supplied policy, always read-only. Run
`pnpm lore status --platform opencode` to inspect
[OpenCode registration](docs/reference/opencode.md). Only a client snapshot can report a connection.
See [troubleshooting](docs/guides/troubleshooting.md) for missing evidence or failed checks.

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

The checks cover formatting, linting, strict type checking, the engine, MCP, diagnostics and
repository boundaries. Run `pnpm test:isolation` to exercise simultaneous projects and probes. Tests
use disposable synthetic projects and require no registrations or credentials.

## How Lore will work

For example, a library and a dashboard can share the library's engineering notes. The developer
associates both checkouts with one project. The project defines which Markdown files are available
and how decisions are organized. Each client starts a local process bound to that project. If the
project cannot be established, the process exposes no documents or project details.

## Start here

- [Documentation index](docs/README.md) — design, decisions and engineering guidance.
- [Roadmap](docs/plans/roadmap.md) — implementation order and adoption criteria.
- [Contributing](CONTRIBUTING.md) — local workflow and verification commands.
- [Agent instructions](AGENTS.md) — operating rules for coding agents.
- [Security](SECURITY.md) — trust boundaries and private reporting.
- [Changelog](CHANGELOG.md) — changes by release.
