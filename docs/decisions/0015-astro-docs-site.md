---
number: '0015'
title: Astro documentation site workspace package
date: '2026-12-18'
status: accepted
---

# Astro documentation site workspace package

## Context

Lore previously maintained a five-page static HTML site under `site/` (`index.html`,
`getting-started.html`, `cli.html`, `mcp.html` and `clients.html`) alongside over 50 authoritative
Markdown documents under `docs/`. While opening `site/index.html` directly over `file://` required
no build step, the two surfaces drifted over time and none of the Markdown architecture
specifications, ADRs, guides or reference contracts were rendered in Lore's **Illuminated Twilight**
Figma design system.

At the same time, [ADR 0003](0003-runtime.md) and [ADR 0014](0014-charm-tui-package.md) require the
root `@staleco/lore` package to remain strictly zero-dependency on Node.js 24, and
[the documentation](../../packages/docs-public/README.md) must stay plain Markdown readable without
a build tool, special renderer or MCP server.

## Decision

Introduce a private `pnpm` workspace package (`@staleco/lore-site`) in `site/` built with **Astro**
to render both the five flagship documentation pages and the allowlisted repository Markdown under
`docs/`:

- **Strict dependency isolation:** Keep root `@staleco/lore` zero-dependency and keep `packages/`
  reserved for runtime companions (`@staleco/lore-tui`). Declare `astro` as a pinned exact
  `devDependency` strictly inside `site/package.json` (`"private": true`), added to
  `pnpm-workspace.yaml`.
- **Single source of truth for Markdown:** Load `docs/README.md` and the six explicit allowlisted
  categories (`architecture`, `decisions`, `engineering`, `guides`, `plans` and `reference`)
  directly via Astro's Content Layer `glob` loader without copying files or imposing frontmatter on
  non-ADR documents. Rewrite relative `.md` links at build time into Astro routes while resolving
  links outside `docs/` cleanly.
- **Figma Illuminated Twilight visual fidelity:** Share reusable Astro layouts and components
  (`SiteHeader`, `SiteFooter`, `DocsLayout`, `NavigationMenu`, `DocPager`, `DocCallout`,
  `StatusBadge`, `TerminalCard`, `HeroBlueprint`) across both the five flagship pages (`/`,
  `/getting-started/`, `/cli/`, `/mcp/`, `/clients/`) and rendered Markdown docs (`/docs/...`).
  Default to Light Mode (Archival Drafting Paper) with an opt-in Dark Mode (Architectural Slate)
  toggle.
- **Controlled GitHub Pages publication:** Keep
  [`.github/workflows/pages.yml`](../../.github/workflows/pages.yml) manual (`workflow_dispatch` on
  `main`), build `site/dist` with a configurable `ASTRO_BASE` (defaulting to `/lore` for GitHub
  Project Pages and `/` locally), verify no symlinks exist in the artifact, write `.nojekyll`, and
  upload `site/dist`.

[ADR 0021](0021-versioned-documentation.md) amends the publication source: dispatch still runs from
`main`, but release documentation comes from the matching tag. Development content belongs in an
unreleased preview. [ADR 0022](0022-release-pages.md) combines approval for the release and its
Pages deployment. [ADR 0025](0025-public-and-developer-documentation.md) narrows the published set
to the public categories without routing decisions, engineering standards or plans on the site. See
the [rollout plan](../plans/versioned-documentation.md) and the
[proposed change to content roots and hosting](0026-documentation-roots.md).

## Alternatives considered

- **Keep five hand-authored HTML files in `site/`:** Preserves direct `file://` preview with zero
  build dependencies, but leaves `docs/**/*.md` unstyled on the web and duplicates reference prose
  across HTML and Markdown.
- **Write a custom zero-dependency Node Markdown-to-HTML compiler:** Avoids adding Astro to
  `pnpm-lock.yaml`, but requires maintaining bespoke Markdown parsing, syntax highlighting, heading
  slugification and layout templating in-house.
- **Adopt a heavy multi-framework docs platform (Docusaurus/Next.js):** Brings React runtime bundles
  and large dependency trees without matching the lightweight static HTML output of Lore's custom
  Figma design system.

## Consequences

- `site/` no longer opens via raw `file://site/index.html`; local preview uses `pnpm run docs:dev`
  or `pnpm run docs:build && pnpm run docs:preview`.
- `pnpm-lock.yaml` includes Astro and its build-time dependencies under the `site/` workspace
  package. CI originally audited these dependencies. During the personal MVP,
  [dependency audits](../guides/github-workflows.md#dependency-audits) are optional local checks.
  Root `@staleco/lore` runtime behavior, tests and container image (`.dockerignore` excludes `site`)
  remain unaffected.
- Updating Markdown in `docs/` updates the next build from that revision. Under ADR 0021, a new
  build of `main` does not change historical release snapshots.
- Acceptance requires demonstrating:
  1. Root `@staleco/lore` remains zero-dependency and `pnpm test:boundaries` passes.
  2. `pnpm run docs:build` renders all five flagship pages and all allowlisted `docs/**/*.md` files
     with rewritten links and zero build errors.
  3. `pnpm typecheck`, `pnpm lint` and `pnpm format:check` pass cleanly.
