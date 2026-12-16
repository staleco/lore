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
[preview contract](../architecture/client-integrations.md#opencode-session-checks).

Treat a location as the scope of the registration. It cannot prove which conversation receives a
reply. Apply [session isolation](0005-isolation.md) to saved instructions, tool schemas and history
as well as document reads. Require [client evidence](../plans/opencode-isolation.md#personal-use)
that a move or a new binding at the same path cannot reuse another project's data. The
[2.5.1 review](../plans/opencode-isolation.md#session-isolation) leaves that condition unmet.

Preview by default. Require explicit consent to publish or restore. Create only an absent plugin and
keep a private proof of ownership outside the client directory. Restore only an unchanged
installation. Keep live installation closed until a maintainer verifies the client in isolation.

## Alternatives

Rewriting a shared configuration requires a lossless editor and conflict-aware rollback. A
project-local registration puts workstation settings in a checkout. Neither solves the risk of
inheriting the wrong project in nested checkouts.

## Consequences

The client must provide its own plugin SDK. Lore continues to use Node built-ins. The plugin
references a trusted checkout and Node executable; restore before moving either. Client discovery,
location changes and unloading need
[client-specific evidence](../reference/client-compatibility.md). Synthetic tests must demonstrate
exact restoration, conflict handling and isolated sessions.
