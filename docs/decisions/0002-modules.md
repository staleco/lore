---
number: '0002'
title: Single package and module boundaries
date: '2026-12-14'
status: accepted
---

# Single package and module boundaries

## Context

The first MCP server and future CLI need the same document operations and release cadence. Separate
published packages would require coordinating versions before there are independent consumers.

## Decision

Use one private ESM package. Separate document behavior, confined filesystem access, policy,
resolution and interface adapters [within the package](../architecture/overview.md). Pass a verified
session into operations. Keep transport payloads and process output at the edges.

## Consequences

Tests can exercise document behavior without launching a client. Internal boundaries require review
because a package manager will not enforce them. Reconsider a workspace when a component has a
demonstrable independent consumer or release lifecycle.

[ADR 0014](0014-charm-tui-package.md) (proposed) evaluates introducing a `pnpm` workspace for an
optional Go Charm TUI companion package while keeping core module boundaries unchanged. This
decision remains in effect unless ADR 0014 is accepted.
