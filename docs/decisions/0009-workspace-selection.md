---
number: '0009'
title: Select one registered project from a trusted workspace
date: '2026-12-14'
status: accepted
---

# Select one registered project from a trusted workspace

## Context

The [registry](0008-project-registry.md) associates checkouts with projects. Launch directories and
client status reports may describe a different location from the workspace a developer intends to
open. Guessing wrong can disclose project metadata at initialization.

## Decision

Accept one explicit absolute `--workspace` directory at launch. Resolve its canonical ancestors
against a single developer registry snapshot. Stop at the first `.git` directory or file, including
a worktree marker, without reading Git configuration. Within that boundary require one project ID.
Honor explicit directory links even where Git metadata is absent. Reject conflicting selectors,
ambiguous links and redirected stored paths before discovery.

Verify the selected policy and stored root. Fix the resulting session for the process lifetime as
required by [ADR 0005](0005-isolation.md). Workspace writes require both a writable registration and
`--read-write` at launch. Diagnostic probes always run read-only.

## Alternatives

Using the current directory would make a client's launch behavior part of the trust boundary.
Picking the longest prefix alone could inherit a parent project in an unlinked checkout or hide
conflicting links. Invoking Git would introduce an external dependency and local configuration
during resolution.

## Consequences

The registry format and
[MCP tool contract](../../packages/docs-public/reference/mcp-compatibility.md) stay compatible.
Older versions require `--config`. A workspace path identifies a location, not a checkout's history
or contents. A launcher must supply a trusted path and restart to change authority.

Verify nested checkouts, aliases, independent worktrees and concurrent sessions using disposable
projects. Failed selection must produce no project frames or document changes.
