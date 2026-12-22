---
number: '0021'
title: Release-aligned, versioned documentation
date: '2026-12-21'
status: accepted
---

# Release-aligned, versioned documentation

## Context

In the withdrawn `v0.1.0` build, `lore init` initialized only the private registry. The
[development reference](../../packages/docs-public/reference/cli.md#project-initialization) also
described project scaffolding and `--registry-only`. Both checkouts reported `0.1.0`. Publishing
`main` with a version badge can therefore give users instructions their CLI cannot run.

[ADR 0007](0007-releases.md) makes the root [manifest](../../package.json) authoritative for Lore's
version. [ADR 0015](0015-astro-docs-site.md) specifies a manual Pages build from `main`. This
decision changes which revision supplies published documentation while retaining Astro, the Markdown
allowlist and explicit publication approval.

## Decision

[ADR 0022](0022-release-pages.md) amends step 3 below: the reviewed release dispatch now includes
Pages publication. The withdrawn tag is no longer a backfill target.
[ADR 0025](0025-public-and-developer-documentation.md) limits snapshots to the public categories.
[ADR 0026](0026-documentation-roots.md) proposes a separate source root for those categories.

Publish a permanent documentation snapshot alongside each Lore release, including patch releases.
Use the same version as the software. Keep one working copy of
[public Markdown](../../packages/docs-public/README.md) and use Git tags for history. The
[delivery plan](../plans/versioned-documentation.md) tracks rollout.

### Finding the right instructions

Under the configured site base (`/lore` on GitHub Project Pages):

- `/lore/` serves the latest stable release with a successfully published snapshot.
- `/lore/vX.Y.Z/` serves the exact release. Release notes link here so their instructions never
  advance to another version.
- `/lore/next/` previews a reviewed revision of `main`, visibly marked **Unreleased** even when its
  manifest matches the latest release.

Replace the header badge with a version selector. Keep readers on the equivalent page when it exists
in the selected version; otherwise open that version's index. Older snapshots link to the latest
stable docs. Keep the version list and latest marker separate from frozen release content.

Use **Available since** and **Deprecated since** with verified release numbers where behavior
changes. Mark experimental, unreleased and planned work explicitly. An accepted decision or a
[roadmap](../plans/roadmap.md) target alone does not establish availability.

### Publishing a release

1. Build and smoke-test the Astro pages, Markdown and assets from the release candidate after the
   version bump. Check examples against that revision's CLI and MCP contracts before tagging.
2. Verify that the release tag resolves to the tested commit and matches its root manifest. Pin
   repository links to that tag and keep internal links and assets within the snapshot.
3. With explicit approval, dispatch the [Pages workflow](../../.github/workflows/pages.yml) from
   `main` with the release tag. The [release workflow](../../.github/workflows/release.yml) uses
   `GITHUB_TOKEN`, so its release event cannot be relied on to start another workflow.
4. Assemble and verify one Pages artifact containing prior snapshots, the new snapshot and any
   approved preview. Deploy it as a unit. Advance the default only for a newer stable release.
   Backfills and retries must never move the default backwards.

## Alternatives

- **Publish only `main` with a version badge:** the badge cannot distinguish post-release work.
- **Keep a Markdown directory per version:** duplicates content in the working tree and makes local
  searches return conflicting instructions.
- **Replace the site on each release:** keeps the default current but breaks historical references
  for users who have not upgraded.

## Consequences and verification

The Pages artifact grows with each release. Preserve verified snapshots for reuse so routine
publication does not require rebuilding every historical toolchain. Backfill only from verified
release material, never from today's working tree.

Before rollout, verify that each snapshot describes its own CLI. Check version switching, deep
links, assets and source links under both `/lore` and `/`. Reject a tag mismatch or missing prior
snapshot before deployment.

If publication fails after the software ships, report the docs as pending, keep the last successful
site available and retry from the same tag. Verify that a retry preserves older URLs and does not
require a new software release.
