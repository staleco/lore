---
number: '0003'
title: Node.js, native TypeScript and dependencies
date: '2026-12-14'
status: accepted
---

# Node.js, native TypeScript and dependencies

## Context

Launching a server from another checkout should not depend on a bundler, a development loader or a
stale build artifact. Supporting several runtime versions would increase the initial test matrix.

## Decision

Target Node.js 24 with native TypeScript stripping. Use ESM, explicit `.ts` extensions, erasable
syntax and separate strict type checking. Pin pnpm and development tools, commit the lockfile and
use Node built-ins for the initial runtime.

## Consequences

There is no transpilation step to repair invalid runtime imports. Exercise entrypoints in real Node
processes as they are added. Treat new runtime dependencies as an architectural change: document the
need, maintenance and security costs, startup impact and alternatives before changing the boundary
test.

[ADR 0014](0014-charm-tui-package.md) (proposed) proposes an optional Go toolchain and platform
`optionalDependencies` scoped strictly to a separate TUI launcher package, leaving the core
`@staleco/lore` package zero-dependency. This decision remains in effect unless ADR 0014 is
accepted.
