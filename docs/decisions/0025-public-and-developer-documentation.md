---
number: '0025'
title: Separate public and developer documentation
date: '2026-12-22'
status: accepted
---

# Separate public and developer documentation

[ADR 0026](0026-documentation-roots.md) proposes replacing the shared root described here. See the
[developer index](../README.md#maintaining-the-split) for the current checkout layout.

## Context

[ADR 0015](0015-astro-docs-site.md) renders `docs/README.md` and six Markdown categories with Astro.
That pattern also published Lore's decision records, engineering standards and plans: material aimed
at contributors rather than at people installing and using the CLI.
[ADR 0021](0021-versioned-documentation.md) keeps one working copy of Markdown and publishes release
snapshots from the same files.

The published set is therefore a product boundary, not only a rendering choice. A page that explains
maintenance internals or an unreleased plan can be mistaken for user-facing behavior. Moving the
boundary also has to keep Lore's own dogfooding policy and the site's relative-link rewriting
working.

## Decision

Split the working copy by audience:

- **Public:** `docs/README.md`, `docs/assets/`, `docs/architecture/`, `docs/guides/` and
  `docs/reference/`. These categories and the
  [documentation index](../../packages/docs-public/README.md) are rendered by the
  [Astro site](../../site/README.md).
- **Developer:** `docs/developer/`, with the decision records at its root and `engineering/` and
  `plans/` subdirectories. The [developer index](../README.md) is the entry point. These pages are
  not routed on the site; a public page that links into the directory resolves to its repository
  source URL.

Keep the public Markdown allowlist in
[`site/src/content.config.ts`](../../site/src/content.config.ts) and
[`ALLOWED_DOC_CATEGORIES`](../../site/src/lib/docs.ts) aligned. Update Lore's own
[policy](../../lore.config.json) so `adr.directory` is `developer` and the developer tree is
discoverable as the `developer` category. The policy still resolves `docsRoot` to `./docs`, so the
CLI and MCP search both trees locally.

Lore's policy accepts a single top-level `adr.directory` without slashes. That is why decision files
sit at the root of `docs/developer/` instead of a nested `decisions/` folder.

## Alternatives

- **Keep publishing every category and label developer pages:** labels do not stop a search engine,
  a deep link or a reader from treating an internal plan as product documentation.
- **Create `packages/docs-public`:** `packages/` is reserved for runtime companions by ADR 0015 and
  is a pnpm workspace and boundary-scan root. Public documentation is not a package, and moving it
  there would add workspace, policy and CI indirection without changing what readers see.
- **Publish developer docs from a second site:** duplicates the docs toolchain and versioned
  publication for an audience that reads the repository.

## Consequences and verification

Retained release snapshots keep their old routes, including `/docs/decisions/`, `/docs/plans/` and
`/docs/engineering/`. New releases omit those routes; a public page that still references one
renders a repository source link instead of a broken internal route. Public links into
`docs/developer/` therefore assume the repository is readable by the intended audience.

Lore's category discovery classifies by the first directory segment, so
`lore list --category decisions` becomes `--category developer` for Lore's own checkout. The ADR
sequence still resolves because the configured directory is `developer`.

Before merging, verify that the Astro collection loads only the public categories, the site smoke
check covers no developer routes, `check-hygiene --only links` passes, and no public index links to
an unpublished page except through the repository fallback.
