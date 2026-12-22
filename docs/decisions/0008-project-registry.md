---
number: '0008'
title: Developer-owned project registry
date: '2026-12-14'
status: accepted
---

# Developer-owned project registry

## Context

Developers need a stable name for an explicit documentation binding and a way to associate several
checkouts with it. Checkout paths and access preferences are private to the developer. A change to
the policy's root must not silently redirect a named probe.

## Decision

Keep one [versioned JSON registry](../../packages/docs-public/reference/registry.md) outside
repositories. Record the canonical policy path, canonical documentation root and access preference
per project. Associate each canonical repository directory with at most one ID. Recheck the selected
binding before use. Keep probes read-only. These rules extend [ownership](0004-ownership.md) and
[session isolation](0005-isolation.md).

Serialize cooperating writers with an exclusive local lock. Validate and publish complete snapshots,
rejecting unfamiliar formats and detected conflicts. Make recovery explicit rather than guessing
when a lock is abandoned.

## Alternatives

Repository-local link files would put workstation state into project trees. Storing only the policy
path would follow a changed root without developer review. Separate project and mapping files would
require coordinating updates across files to prevent dangling references.

## Consequences

Updates read and validate the whole bounded registry. A hard interruption may need
[manual recovery](../../packages/docs-public/guides/registry-recovery.md). Stored paths identify
locations, not immutable checkout contents. Future schema changes need a migration and downgrade
strategy.

Verify that concurrent successful changes survive, an interrupted replacement preserves the old
snapshot, and two developer homes can diagnose the same ID against different roots. A mapping alone
does not establish an active workspace or authorize a client change.
