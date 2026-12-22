---
number: '0024'
title: Publish the first version over unversioned Lore docs
date: '2026-12-22'
status: accepted
---

# Publish the first version over unversioned Lore docs

## Context

[ADR 0023](0023-pages-history.md) required HTTP 404 at both the site root and `versions.json` before
the first release. Lore already serves an unversioned homepage. Removing it to pass the check would
interrupt access before the replacement had been verified.

## Decision

When `versions.json` returns HTTP 404, accept either an empty root (HTTP 404) or the original Lore
homepage (HTTP 200). Recognize that HTML by its title, unversioned `site.js` and CLI and docs links
at the configured base. Reject version selectors, index references and unexpected pages.

Release must still start at `0.0.0` with no stable tags. After the release ships, Pages can publish
or retry only the sole stable tag until the index is live. The first deployment replaces the
unversioned site without importing its files as release history.

## Alternatives and consequences

Accepting any HTTP 200 could hide a wrong URL or a lost index. The narrow homepage check depends on
the original markup and a trusted Pages origin. If that markup changes, review the site before
changing the check. [Publication tests](../../tests/ci/docs-publication.test.ts) cover the first
release and retries at both bases, plus rejection of mixed pages and conflicting history.
