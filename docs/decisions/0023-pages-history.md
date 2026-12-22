---
number: '0023'
title: Restore Pages history from releases and the live site
date: '2026-12-21'
status: accepted
---

# Restore Pages history from releases and the live site

## Context

[ADR 0022](0022-release-pages.md) required a provisioned marker even for the first dry run. Keeping
a separate Git history for Pages also required repository writes before and after deployment. Each
stable release already has a protected annotated tag and an archive of its tested documentation.

## Decision

[ADR 0024](0024-unversioned-pages.md) amends the first-release root check to allow migration from
Lore's unversioned homepage.

Replace the marker and checkpoint requirements in ADR 0022. Use the stable tags as the expected
release list. Verify each GitHub Release archive against its tag and preserve every stable entry in
the live `versions.json`. A release candidate must advance from the latest live version. Pages may
add only the requested tag. For the first release, require the unreleased baseline, no prior stable
tags and HTTP 404 at the site root and index. Pages can retry the sole tag on an empty site.

Keep the shared publication lock, full-site preflight, automatic index comparison and live checks.
Restore a retained preview from the configured HTTPS site using `next/paths.json` and compare the
rebuilt inventory with the live index. Only an explicit preview refresh builds from `main`.

## Alternatives and consequences

Expiring Actions artifacts cannot provide durable history. Trusting only the live index could drop a
release if that index were stale. Checking tags and assets costs more requests but independently
pins every stable snapshot. Preview retention depends on the integrity and availability of the Pages
origin. An unpublished preview has no saved retry copy.

GitHub Release and Pages publication remain separate operations. If deployment fails, inspect the
live site and [retry publication](../guides/cloudflare.md#retry-a-pending-release) for the same tag.
Verify that first-release checks need no setup, lost history blocks subsequent releases and retries
preserve historical URLs even if the previous deployment already reached Pages.
