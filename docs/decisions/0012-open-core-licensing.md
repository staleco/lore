---
number: '0012'
title: Open-core licensing under Apache-2.0
date: '2026-12-16'
status: accepted
---

# Open-core licensing under Apache-2.0

## Context

Lore previously used a proprietary portfolio review license that allowed viewing source code but
forbade running, modifying or adopting it without written permission. Because Lore is a local-first
tool that sits between private repositories and coding assistants, developers and reviewers need to
audit and run the code freely to evaluate its security boundaries and usefulness. At the same time,
Stale Co. wants to keep the option open to build separate team, CI or hosted products on top of Lore
without turning the local core into a closed or restrictive package.

## Decision

License this repository — Lore's local core (document engine, confined filesystem, policy and
registry layers, CLI, diagnostics, stdio MCP server and client adapters) — under the
[Apache License 2.0](../../LICENSE), with copyright attributed to Stale Co. in
[NOTICE](../../NOTICE) and `"license": "Apache-2.0"` in [`package.json`](../../package.json).

Keep open-core boundaries clean by repository rather than dual-licensing files inside this checkout.
Everything in this repository remains Apache-2.0. Any future commercial, hosted, team or enterprise
offerings live in separate repositories that build on top of the open core. Lore and Stale Co.
trademarks remain reserved under Section 6 of the Apache License 2.0.

Open-sourcing the repository is distinct from public package publication. Keep `"private": true` in
[`package.json`](../../package.json) until public registry distribution is decided separately under
[ADR 0007](0007-releases.md).

## Alternatives considered

- **Keep the Portfolio Review License:** Prevents reviewers and developers from legally running or
  adopting Lore locally and undermines trust in a security-focused local MCP tool.
- **MIT License:** Equally permissive for adoption, but lacks Apache-2.0's explicit patent grant,
  trademark reservation clause and standard `NOTICE` mechanism.
- **AGPL or source-available (BSL) licensing:** Adds corporate legal friction for individual and
  team adoption without providing meaningful protection for a local CLI and stdio MCP server.

## Consequences

- Developers, portfolio reviewers and Stale Co. projects can clone, audit, run and contribute to
  Lore under a standard OSI-approved license without needing a separate contributor license
  agreement.
- The local [module boundaries](../../packages/docs-public/architecture/overview.md) remain
  independent of any future hosted or commercial layer; proprietary code must never be mixed into
  this repository.
- Public npm distribution and release readiness remain governed separately by
  [ADR 0007](0007-releases.md), verified by `pnpm test:boundaries` requiring `"private": true` until
  a release decision changes that contract.
