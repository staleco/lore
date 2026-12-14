# Lore

Lore is a local-first developer knowledge platform by Stale Co. Its goal is to let developers and
their coding tools consult the same project documentation from several repositories. The Markdown
files stay with the project that owns them. Edits land in that checkout for review.

The repository currently lives under `jazicorn`, with a future move to `stale-co` planned.
`@stale-co/lore` is the private package name, independent of the GitHub owner.

**Status: repository foundation (unreleased).** This checkout contains engineering guidance,
architecture decisions and executable repository checks. The document engine, MCP server and `lore`
CLI are planned. There is no client setup step yet.

## Verify a checkout

Use Node.js 24 (see [`.node-version`](.node-version)) and the pnpm version pinned in
[`package.json`](package.json). With those tools on your path, run from the repository root:

```sh
pnpm install --frozen-lockfile
pnpm check
```

The checks cover formatting, linting, strict type checking and repository boundaries. They require
only this checkout. No project registry, credentials or developer documentation corpus is needed.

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
