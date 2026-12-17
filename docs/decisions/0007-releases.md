---
number: '0007'
title: Independent versioning and local distribution
date: '2026-12-14'
status: accepted
---

# Independent versioning and local distribution

## Context

An adopter may update its documentation tooling without releasing its own software. Coupling Lore to
the adopter's release process would make independent updates and rollback harder.

## Decision

Keep `@staleco/lore` private and run from a local checkout initially. Use independent semantic
versioning. `package.json` is the version source for the future CLI and MCP identity; `0.0.0` marks
the unreleased foundation. Do not derive the name or version from a GitHub owner or registration.

## Consequences

Record user-facing changes in the [changelog](../../CHANGELOG.md). Before a release, verify a clean
frozen install, run `pnpm check`, confirm the reported versions agree and document any configuration
migration and recovery steps. A version alone does not authorize client changes. Public distribution
requires a separate decision.

[ADR 0014](0014-charm-tui-package.md) (proposed) adds optional multi-platform TUI binary packages
whose public publication remains gated on a separate release decision under this policy.
