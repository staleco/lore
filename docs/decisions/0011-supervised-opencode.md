---
number: '0011'
title: Supervise one OpenCode session per linked workspace
date: '2026-12-16'
status: proposed
---

# Supervise one OpenCode session per linked workspace

## Context

The [global plugin preview](0010-client-integrations.md) asks OpenCode to launch Lore. On the
reviewed Mac, the
[supervisor cannot account for detached children](../plans/opencode-isolation.md#live-readiness-review)
if OpenCode dies during launch. It also cannot give each child separate permissions or observe
Lore's responses to hidden tools through OpenCode.

## Proposal

Evaluate a narrower entrypoint: the developer selects one absolute workspace for a fresh, private
OpenCode session. A local launcher verifies the [registry binding](0009-workspace-selection.md)
before starting either process. An unlinked or ambiguous selection gets no Lore access. A second
terminal gets a separate pair of processes, even for the same project.

The launcher owns both process handles and acts as Lore's MCP client. It starts the existing
[stdio server](0006-mcp.md) read-only and starts OpenCode separately, with no permission to spawn
children or open the documents. The OpenCode plugin offers native search and read tools through a
private channel to the launcher. Only the launcher constructs MCP requests. Tool input cannot select
a workspace, session, access mode or arbitrary method.

Require one fixed local session from creation through shutdown. End access before unloading or
changing location. A new binding requires a fresh session, history and channel. If a host can move
the session or reuse its history outside that boundary, decline the host. Checking the current
directory after a move cannot undo disclosure. See [ADR 0005](0005-isolation.md).

## Alternatives

- Keep the global plugin as the candidate for ordinary OpenCode startup. Its existing verification
  requirements still apply.
- Calling the engine inside OpenCode would grant the host direct access to the document tree. A
  shared HTTP service would add a listener and a new transport to secure and maintain.

## Consequences

The developer would start a dedicated session rather than attach to a shared service. This costs one
process pair per workspace and does not provide automatic integration on ordinary startup. Existing
MCP callers keep the same transport and tool contract. The native tools alone cannot establish an
OpenCode MCP connection or qualify the global installer.

Proceed only with the
[bounded feasibility check](../plans/opencode-isolation.md#supervised-session). Require independent
evidence of actual OpenCode tool execution, confinement, concurrent bindings, revocation and
restoration before considering support. Writable access needs a separate review.
