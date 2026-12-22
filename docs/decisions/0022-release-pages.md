---
number: '0022'
title: Verify the complete site and publish Pages with Release
date: '2026-12-21'
status: accepted
---

# Verify the complete site and publish Pages with Release

## Context

[ADR 0021](0021-versioned-documentation.md) pins each snapshot to its release. A valid new snapshot
can still fail to assemble with the previous site. A separate manual dispatch can also leave a
published release pointing to missing documentation.

## Decision

[ADR 0023](0023-pages-history.md) replaces the initial marker and checkpoint promotion described
below with verification against release tags, GitHub Release assets and the live Pages index.
[ADR 0026](0026-documentation-roots.md) describes the move to Cloudflare with the same safeguards.

The reviewed, manual **Release** dispatch authorizes both publication steps. This amends the
separate Pages dispatch in ADRs [0015](0015-astro-docs-site.md) and
[0021](0021-versioned-documentation.md). Before pushing, verify the local candidate archive with the
retained releases and preview, including the root and every mount. Require the previous release to
match the live index. Only the unreleased baseline can start from the provisioned initial marker.

After a successful dry run on `main`, show a confirmation code derived from the dispatch commit,
selected increment and proposed version. Require a match before creating the release commit. This
catches accidental changes without reading Actions history. The code is reproducible, so it cannot
prove a prior run succeeded or replace review and verification during the real release.

After creating the GitHub Release, call Pages directly with the exact tag, base and index digest.
Verify the published asset against the tag and reproduce the same index before deploying. Promote
the checkpoint only after the served index, root and release landing page match the assembled site.
Manual Pages runs remain available for checks, recovery and reviewed previews.

## Alternatives and consequences

Deploying first could advertise an unavailable release. A `release: published` trigger is unreliable
for a release created with `GITHUB_TOKEN`. Repeating assembly costs runner time but checks the
actual published bytes. GitHub cannot publish both resources atomically: a failed deployment leaves
the release available with docs pending.
[Retry publication](../guides/cloudflare.md#retry-a-pending-release) from the same archive. Verify
that broken history blocks publication, stale pages prevent promotion and a retry preserves
historical URLs without another version bump.
