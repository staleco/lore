---
number: '0010'
title: Install location-scoped client adapters with reversible changes
date: '2026-12-14'
status: proposed
---

# Install location-scoped client adapters with reversible changes

## Context

A global command with a fixed project would start in unrelated locations. A process directory,
connection name or session ID does not identify a trusted workspace. Client settings can also
contain credentials, overrides and comments that Lore must preserve.

## Proposal

Verify each client separately. For OpenCode V2, use a dedicated, auto-discovered server plugin. Take
the plugin instance's local directory as the only workspace signal. Register one unpooled, read-only
local server per verified location. Leave existing registrations alone. Apply
[workspace selection](0009-workspace-selection.md) again in the server before initialization.

For OpenCode, pin the verified binding for the lifetime of the registration, including retries. Pass
an [expected binding](../plans/opencode-isolation.md#fixed-workspace-bindings) with each launch. It
can reject a mismatch but cannot select a project or grant access. A different binding requires a
new registration, connection and conversation. Do not update an active registration in place when
the registry changes.

Give each activation a fresh opaque server name. OpenCode looks up the server by name when a
captured tool runs. Reusing `lore` could send an old request to a replacement. Accept changing tool
IDs and check both the previous and generated permission actions. Use direct tools so a permission
check can be matched to the original call. Require a newly observed conversation and revoke wrapped
calls on retirement. See the
[preview contract](../../packages/docs-public/architecture/client-integrations.md#opencode-session-checks).

Treat a location as the scope of the registration. It cannot prove which conversation receives a
reply. Apply [session isolation](0005-isolation.md) to fresh, independent local conversations.
Require [client evidence](../plans/opencode-isolation.md#personal-use) that each sees only its own
instructions, tool schemas and results, including after fresh setup at a reused path.

The original proposal also required OpenCode to prevent history transfer on a move. The
[2.5.1 review](../plans/opencode-isolation.md#session-isolation) found no way to do that from the
plugin. For the personal MVP, exclude moving, forking or resuming a conversation across projects.
Document the
[risk and workaround](../../packages/docs-public/guides/opencode-adapter.md#keep-projects-separate).
Continue to revoke calls on an observed move. Revisit host enforcement after the MVP.

Preview by default. Require explicit consent to publish or restore. Create only an absent plugin and
keep a private proof of ownership outside the client directory. Restore only an unchanged
installation. Require verified client support for installation with `--apply` alone.

The original proposal deferred all installation until isolated verification. A temporary ancestor
plugin cannot demonstrate global discovery with ordinary startup. For the personal MVP, allow
`lore install opencode --experimental --apply` to publish the same read-only loader and receipt
before verification. This opt-in changes no ownership, binding or access checks.

Use the developer's usual settings, history and shared service for the separately authorized
[global terminal check](../plans/client-verification.md#global-terminal-check). A running host could
load the plugin in any linked workspace immediately. Review links before installation. Defer local
plugin testing, broader repository access checks and sandbox hardening until after MVP 6. A
successful read alone cannot establish verified support.

## Alternatives

Rewriting a shared configuration requires a lossless editor and conflict-aware rollback. A
project-local registration puts workstation settings in a checkout. Neither solves the risk of
inheriting the wrong project in nested checkouts.

## Consequences

The client must provide its own plugin SDK. Lore continues to use Node built-ins. The plugin
references a trusted checkout and Node executable; restore before moving either. Client discovery,
location changes and unloading need
[client-specific evidence](../../packages/docs-public/reference/client-compatibility.md). Synthetic
tests must demonstrate exact restoration, conflict handling and isolated sessions.
