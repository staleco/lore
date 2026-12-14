# Lore

Lore is a local-first developer knowledge platform by Stale Co. Its goal is to let developers and
their coding tools consult the same project documentation from several repositories. The Markdown
files stay with the project that owns them. Edits land in that checkout for review.

The repository currently lives under `jazicorn`, with a future move to `stale-co` planned.
`@stale-co/lore` is the private package name, independent of the GitHub owner.

**Status: local stdio MCP server (unreleased).** Start Lore with an explicit project policy to
discover, search and read Markdown and look up or number decisions. Sessions default to read-only.
An explicit `--read-write` launch also enables exact edits and controlled file creation or
replacement.

From this checkout with Node.js 24, substitute the absolute path to your policy:

```sh
node src/mcp/server.ts --config /absolute/path/to/lore.config.json
```

The server waits for JSON-RPC on stdin. Follow the
[local walkthrough](docs/guides/local-mcp-server.md) to try a synthetic project. The `lore` CLI and
automatic workspace selection are planned.

## Verify a checkout

Use Node.js 24 (see [`.node-version`](.node-version)) and the pnpm version pinned in
[`package.json`](package.json). With those tools on your path, run from the repository root:

```sh
pnpm install --frozen-lockfile
pnpm check
```

The checks cover formatting, linting, strict type checking, the engine, MCP and repository
boundaries. Run `pnpm test:isolation` to exercise two projects in one process and in separate server
processes. Tests use disposable synthetic projects and require no registrations or credentials.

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
