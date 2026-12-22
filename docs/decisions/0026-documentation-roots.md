---
number: '0026'
title: Separate documentation roots and host the public site on Cloudflare
date: '2026-12-22'
status: proposed
---

# Separate documentation roots and host the public site on Cloudflare

## Context

[ADR 0025](0025-public-and-developer-documentation.md) separated audiences inside one documentation
root. Both audiences need guides, so a contributor guide in the shared `guides/` directory could
still appear on the product site. Readers need one website with instructions for using Lore.

## Decision

Keep one repository with two Markdown roots:

- [Developer documentation](../README.md) lives in `docs/`. Its [policy](../../lore.config.json)
  discovers `decisions/`, `engineering/`, `guides/` and `plans/`. It has no website. Anyone with
  repository access can read it.
- [Public documentation](../../packages/docs-public/README.md) lives in `packages/docs-public/` with
  a [separate policy](../../lore.public.config.json). Astro renders its index, guides, reference and
  architecture under `/docs/`. Links to developer material open repository sources at the build's
  revision.

This changes the layout in ADR 0025 and makes an exception to [ADR 0015](0015-astro-docs-site.md):
`packages/docs-public/` is a content directory without a package manifest or runtime dependencies.
Astro stays in `site/`.

Target Cloudflare for the one public site, with the library at `https://lore.staleco.com/docs/`.
Change only the hosting destination in [ADR 0022](0022-release-pages.md). Keep
[release snapshots](0021-versioned-documentation.md) and
[history verification](0023-pages-history.md). The
[migration plan](../plans/versioned-documentation.md#6-move-the-public-site-to-cloudflare) tracks
the separate deployment work.

## Alternatives and consequences

Keeping a single root preserves combined local search but requires authors to distinguish two kinds
of guides inside it. A second website adds another publication process and sends readers to two
destinations. Separate roots allow independent audits and prevent Astro from loading contributor
guides. Each Lore session now searches one audience's documentation. Select the matching policy;
never widen `docsRoot` to the repository to search both.

Verify both policies, ADR discovery, public routes and revision-specific repository links. Check
that contributor guides stay out of the collection and old release archives remain intact.
