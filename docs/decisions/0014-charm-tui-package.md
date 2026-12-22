---
number: '0014'
title: Optional Charm TUI companion packaged via pnpm workspace
date: '2026-12-17'
status: accepted
---

# Optional Charm TUI companion packaged via pnpm workspace

## Context

Lore's [core engine](../../packages/docs-public/architecture/document-engine.md),
[MCP server](../../packages/docs-public/architecture/mcp-server.md),
[registry](../../packages/docs-public/architecture/registry.md) and
[CLI](../../packages/docs-public/reference/cli.md) are intentionally written in strict TypeScript on
Node.js 24 with zero runtime dependencies ([ADR 0003](0003-runtime.md)) and live in a single private
package ([ADR 0002](0002-modules.md)). Non-interactive commands (`status`, `doctor`, `search`,
`read`, `project`, `link`) prioritize scriptability, deterministic exit codes and strict
stdout/stderr separation.

Interactive terminal workflows — such as browsing documentation with live search and rendered
Markdown, guided project onboarding and linking wizards, or rich diagnostic views — benefit from a
dedicated terminal UI (TUI) toolkit. The [Charm](https://charm.land/) ecosystem (`Bubble Tea`,
`Lip Gloss`, `Bubbles`, `Huh`, `Glamour`) provides mature, composable TUI primitives, but its
libraries are written in Go rather than TypeScript. Rewriting Lore's core in Go would discard the
existing Node.js 24 runtime, tests and confinement layer, while reimplementing Charm's full feature
set in TypeScript would require maintaining a bespoke TUI stack.

## Decision

Keep Lore's Node.js 24 TypeScript core unchanged and introduce an **optional Go Charm TUI
companion** packaged in this repository through a `pnpm` workspace:

- **Trust boundary and transport:** The Go binary operates strictly as a local stdio
  [MCP client](../../packages/docs-public/reference/mcp-compatibility.md). It spawns Lore's own MCP
  server with an explicit `--workspace PATH` or `--config PATH` binding, defaults to `--read-only`,
  and never duplicates filesystem confinement, policy validation, registry locking or document
  mutation logic. Any future write flow in the TUI requires both a writable project registration and
  explicit opt-in consent.
- **`pnpm` workspace and optional binary distribution:** Convert the repository to a `pnpm`
  workspace (`pnpm-workspace.yaml`) keeping root `@staleco/lore` dependency-free, while adding an
  optional launcher package (for example `@staleco/lore-tui`) that declares platform-specific
  `optionalDependencies` binary packages (`darwin-amd64`, `darwin-arm64`, `linux-amd64`,
  `linux-arm64`) plus a local `go build` fallback for checkout development.
- **CLI integration without disrupting non-interactive use:** Expose an explicit interactive
  entrypoint (such as `lore tui`) that validates `--workspace` or `--config`, attaches the terminal
  TTY to the Charm binary, tears down the child MCP server on exit or `SIGINT`/`SIGTERM`, and exits
  `1` with recovery instructions if the optional TUI binary is unavailable. All existing
  non-interactive CLI commands and the stdio MCP server continue to work identically when the TUI
  package is absent.
- **Phased TUI scope:** Start with a read-only interactive documentation browser (`Bubble Tea`,
  `Bubbles` search/list and `Glamour` Markdown rendering) over the five read-only MCP tools before
  evaluating interactive `Huh` onboarding/linking flows or opt-in write workflows.
- **Targeted contract and CI updates upon acceptance:**
  - Amend [ADR 0002](0002-modules.md) for the `pnpm` workspace package boundary.
  - Amend [ADR 0003](0003-runtime.md) and update
    [`tests/boundaries/repository.test.ts`](../../tests/boundaries/repository.test.ts) to permit the
    optional Go toolchain and platform `optionalDependencies` scoped strictly to the TUI package
    while keeping the core package `@staleco/lore` zero-dependency.
  - Keep multi-platform binary publication gated under [ADR 0007](0007-releases.md) and keep the
    core OCI image in [ADR 0013](0013-container-distribution.md) Node-only and independent of the
    TUI package.
  - Add a dedicated CI workflow with pinned actions to run `go test ./...` and cross-compile
    platform smoke binaries (including `darwin/amd64`) without blocking core Node checks.

## Alternatives considered

- **Reimplement Charm-style UI in pure TypeScript:** Preserves a single Node.js 24 toolchain and
  avoids platform binary packaging, but requires building and maintaining custom TUI layout,
  input-diffing and terminal Markdown rendering without access to Charm's full library ecosystem.
- **Rewrite Lore in Go:** Produces a single compiled binary with native Charm access, but discards
  the tested TypeScript engine, MCP server, diagnostics and Node.js 24 native-stripping workflow.
- **Host the Go TUI in a separate companion repository:** Keeps Go toolchains and binary CI out of
  Lore completely, but complicates evolving the MCP contract, CLI entrypoint and documentation
  together during early milestones.

## Consequences

- Lore's core security invariants ([ADR 0004](0004-ownership.md), [ADR 0005](0005-isolation.md),
  [ADR 0006](0006-mcp.md)) remain enforced by a single TypeScript implementation; the TUI cannot
  bypass policy limits, exclusions or read-only defaults.
- Contributors working on the TUI package need a Go toolchain in addition to Node.js 24 and `pnpm`;
  contributors working only on the core engine, CLI or MCP server do not.
- Package management and CI gain workspace coordination and per-OS/arch binary build steps once
  implemented.
- Acceptance requires demonstrating:
  1. Root `@staleco/lore` remains zero-dependency and passes `pnpm check` without the TUI binary
     present.
  2. Launching the TUI requires an explicit binding, fails closed on unlinked or ambiguous
     workspaces, advertises only read-only tools by default and cleanly terminates its child MCP
     server on normal exit, `SIGINT`, `SIGTERM` and EOF.
  3. Cross-compiled binaries pass automated Go unit tests and smoke checks (including
     `darwin/amd64`, `darwin/arm64`, `linux/amd64` and `linux/arm64`) in CI.
