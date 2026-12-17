# Features map

**Current stage: [personal MVP 2](../plans/personal-mvp.md) · project onboarding (unreleased).**
This map summarizes Lore's implemented, experimental, planned and proposed capabilities in one
place. Where a feature area is already underway, its planned, deferred and proposed parts are listed
alongside the implemented behavior. Authoritative contracts live in the linked reference,
architecture, decision and plan documents.

## Status legend

| Status                       | Meaning                                                                                                                   |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Implemented (unreleased)** | Built and covered by local automated checks; not yet packaged as a public release.                                        |
| **Experimental**             | Available behind explicit opt-in (`--experimental --apply`), with partial live evidence and known limitations.            |
| **Inspection only**          | Read-only configuration or registration inspection is implemented; installation and restoration are deferred.             |
| **Planned / deferred**       | Tracked on the [personal MVP](../plans/personal-mvp.md) or [roadmap](../plans/roadmap.md) with explicit acceptance gates. |
| **Proposed**                 | Recorded in a proposal or proposed ADR; acceptance, priority or delivery order is undecided.                              |

## Document engine, policy and confinement

The [internal engine](../architecture/document-engine.md) runs synchronously against one immutable
project session with zero runtime third-party dependencies.

| Capability                                | Status                   | Summary                                                                                                                                                                            | Source of truth                                                                                                       |
| ----------------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Document discovery and metadata           | Implemented (unreleased) | Walk allowed Markdown files in name order, derive category counts (`root` last) and parse bounded YAML-like frontmatter.                                                           | [Document engine](../architecture/document-engine.md)                                                                 |
| List, search and ranged reads             | Implemented (unreleased) | Filter by category/status, search literal case-insensitive substrings across paths/frontmatter/lines and read LF-normalized one-based line slices.                                 | [Document engine](../architecture/document-engine.md)                                                                 |
| Decision (ADR) lookup and numbering       | Implemented (unreleased) | Resolve decisions by numeric filename prefix (rejecting missing or duplicate IDs) and preview the next padded number and bucketed or flat path.                                    | [Document engine](../architecture/document-engine.md)                                                                 |
| Exact edits and controlled writes         | Implemented (unreleased) | Replace exact targets (`replaceAll` required for multiple matches) and create or overwrite files (`overwrite` required) via staged atomic writes.                                  | [Document engine](../architecture/document-engine.md), [security](../architecture/security-and-isolation.md)          |
| Project policy and filesystem confinement | Implemented (unreleased) | Validate JSON policies outside the docs root, enforce exclusions, byte/result caps, regular UTF-8 files and symlink/traversal rejection; never invoke Git or a shell.              | [Configuration](../architecture/configuration.md), [security](../architecture/security-and-isolation.md)              |
| Flat-directory ADR path suggestions       | Implemented (unreleased) | Opt into flat ADR directories with `"bucketSize": null` (omitting `firstBucketStartsAtZero`) so `next_adr_number` returns `bucketDirectory: null` and `<directory>/<nextNumber>-`. | [Configuration](../architecture/configuration.md#example-policy), [MCP contract](mcp-compatibility.md#payload-fields) |

## Local MCP server

The [stdio server](../architecture/mcp-server.md) serves one project per process over line-delimited
JSON-RPC 2.0 with an 8 MiB per-frame cap.

| Capability                         | Status                   | Summary                                                                                                                                       | Source of truth                                                                                         |
| ---------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Explicit startup binding           | Implemented (unreleased) | Require `--config PATH` or `--workspace PATH` before discovery; reject mid-session project changes.                                           | [MCP contract](mcp-compatibility.md#session-and-transport)                                              |
| Fixed binding assertion            | Implemented (unreleased) | Verify `--expect-binding` against the independently resolved read-only workspace session before startup.                                      | [MCP contract](mcp-compatibility.md#session-and-transport), [isolation](../plans/opencode-isolation.md) |
| Protocol negotiation and lifecycle | Implemented (unreleased) | Negotiate `2025-06-18`, `2025-03-26` or `2024-11-05` on `initialize`; support `ping`, `tools/list`, `tools/call` and lifecycle notifications. | [MCP contract](mcp-compatibility.md#session-and-transport)                                              |
| Read-only tool surface (default)   | Implemented (unreleased) | Advertise five tools (`describe_docs`, `list_docs`, `search_docs`, `read_doc`, `next_adr_number`) and hide/reject mutations.                  | [MCP contract](mcp-compatibility.md#tool-behavior)                                                      |
| Opt-in write tool surface          | Implemented (unreleased) | Expose `edit_doc` and `write_doc` only with explicit `--read-write` (and a writable registration for `--workspace`).                          | [MCP contract](mcp-compatibility.md#tool-behavior), [walkthrough](../guides/local-mcp-server.md)        |
| Sanitized diagnostics and errors   | Implemented (unreleased) | Reserve stdout for JSON-RPC frames; omit raw inputs, absolute paths, bodies and stack traces from errors.                                     | [Security](../architecture/security-and-isolation.md)                                                   |

## CLI and per-user setup

The [CLI](cli.md) provides setup, direct read-only document access, registry management, diagnostics
and gated client commands.

| Capability                          | Status                   | Summary                                                                                                                                                    | Source of truth                                                                                               |
| ----------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Per-user CLI link setup             | Implemented (unreleased) | Preview and apply `~/.local/bin/lore` installation and receipt-checked removal (`install:cli` / `uninstall:cli`).                                          | [CLI setup](cli.md#cli-setup), [README](../../README.md)                                                      |
| Version and usage output            | Implemented (unreleased) | Report software version (`lore version`) and command help (`lore help`).                                                                                   | [CLI commands](cli.md#commands)                                                                               |
| Direct read-only document commands  | Implemented (unreleased) | Run `lore search` and `lore read` against any linked checkout via explicit `--workspace PATH`, even across concurrent terminals.                           | [Document commands](cli.md#document-commands), [disposable walkthrough](../guides/manual-opencode.md)         |
| Diagnostics (`status` and `doctor`) | Implemented (unreleased) | Check Node version, MCP entrypoint, explicit policy/project/workspace bindings, read-only MCP probes and client registrations with `0`/`1`/`2` exit codes. | [Diagnostic options](cli.md#diagnostic-options), [troubleshooting](../guides/troubleshooting.md)              |
| Registry management commands        | Implemented (unreleased) | Run `init`, interactive `edit`, `project add/list/show/remove`, `link` and `unlink` with atomic batch updates.                                             | [Registry commands](cli.md#registry-commands), [manage projects](../guides/manage-projects.md)                |
| OpenCode plugin commands            | Experimental             | Preview and apply global plugin setup (`install opencode --experimental --apply`) and ownership-checked removal (`restore opencode --apply`).              | [Client commands](cli.md#client-commands), [OpenCode guide](../guides/opencode-adapter.md)                    |
| Optional Charm TUI companion        | Proposed                 | Go Charm TUI (`Bubble Tea`, `Bubbles`, `Glamour`, `Huh`) packaged via `pnpm` workspace as a stdio MCP client behind an interactive `lore tui` command.     | [ADR 0014](../decisions/0014-charm-tui-package.md), [roadmap](../plans/roadmap.md#optional-charm-tui-package) |

## Developer registry and workspace selection

Developer-owned project mappings live separately from project policies in private storage under
`$XDG_CONFIG_HOME/lore/projects.json` or `~/.config/lore/projects.json`.

| Capability                              | Status                   | Summary                                                                                                                                                          | Source of truth                                                                                                                |
| --------------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Private schema v1 registry              | Implemented (unreleased) | Enforce `0700`/`0600` ownership checks, strict 1 MiB JSON validation, lock serialization and atomic replacement (up to 1,024 projects and 4,096 links).          | [Registry format](registry.md#schema-version-1), [registry architecture](../architecture/registry.md)                          |
| Multi-checkout project linking          | Implemented (unreleased) | Register one policy and link multiple checkouts atomically via `project add` / `link`; reject partial updates on conflict.                                       | [Registry commands](cli.md#registry-commands), [recovery](../guides/registry-recovery.md)                                      |
| Interactive staged registry editor      | Implemented (unreleased) | Open a private `0600` staged copy in `VISUAL`/`EDITOR`, validate on exit and reject concurrent changes before publishing.                                        | [Registry commands](cli.md#registry-commands)                                                                                  |
| Fail-closed workspace resolution        | Implemented (unreleased) | Resolve linked roots, nested directories, worktrees and aliases without disclosing inferred IDs on missing, redirected or ambiguous paths.                       | [Configuration](../architecture/configuration.md#resolution-contract), [workspace selection](../guides/workspace-selection.md) |
| Discovery preference storage            | Implemented (unreleased) | Persist optional `"discovery": "explicit"` or `"assisted"` field in schema v1 (both currently require explicit links).                                           | [Discovery preference](registry.md#discovery-preference)                                                                       |
| Assisted discovery prompts              | Planned / deferred       | Post-MVP opt-in prompts to register or link a trusted unlinked checkout containing `docs/`, requiring explicit confirmation.                                     | [Roadmap](../plans/roadmap.md#assisted-discovery)                                                                              |
| Live project switching and auto-refresh | Planned / deferred       | Revisit moving conversations between projects or refreshing active registrations after MVP 6, once hosts can isolate history and retire old connections cleanly. | [Roadmap](../plans/roadmap.md#live-project-switching), [OpenCode isolation](../plans/opencode-isolation.md)                    |

## Diagnostics and client integrations

No client has verified support yet. Diagnostics separate installation, registration, read-only probe
and client-confirmed connection evidence.

| Capability                                       | Status                   | Summary                                                                                                                                                       | Source of truth                                                                                                                         |
| ------------------------------------------------ | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Independent read-only MCP probes                 | Implemented (unreleased) | Spawn Lore's own server read-only with bounded timeouts and verify version, mode and tool counts without exposing private paths or bodies.                    | [Diagnostics](../architecture/diagnostics.md)                                                                                           |
| OpenCode V2 global plugin and synthetic harness  | Experimental             | Level 4 synthetic verification passed; experimental global install passed first live read (after `/reload`) and two-project concurrent reads without reload.  | [Client compatibility](client-compatibility.md), [OpenCode reference](opencode.md), [verify OpenCode](../guides/verify-opencode.md)     |
| OpenCode MVP 6 remaining live verification       | Planned / deferred       | Complete MVP 6B (second checkout and fresh restart), write denial, authorized synthetic writes, closure and restoration checks with separate authorization.   | [Personal MVP](../plans/personal-mvp.md#mvp-6b-second-checkout-and-fresh-restart), [verification plan](../plans/client-verification.md) |
| Codex CLI integration                            | Inspection only          | Level 2 registration inspection (`--client-registration-stdin`); synthetic pairing previewed, automatic adapter paused pending isolation checks after MVP 6.  | [Codex reference](codex.md), [client compatibility](client-compatibility.md)                                                            |
| Antigravity integration                          | Inspection only          | Level 2 MCP file inspection (`--client-config`); automatic startup binding paused pending session-scoped MCP support after MVP 6.                             | [Antigravity reference](antigravity.md), [client compatibility](client-compatibility.md)                                                |
| Claude Code integration                          | Inspection only          | Level 2 MCP file and `system/init` event inspection (`--client-config`, `--client-status-stdin`); installation and restoration deferred until after MVP 6.    | [Claude Code reference](claude-code.md), [client compatibility](client-compatibility.md)                                                |
| Cursor integration                               | Inspection only          | Level 2 MCP file inspection (`--client-config`); adapter and unload verification deferred until after MVP 6.                                                  | [Cursor reference](cursor.md), [client compatibility](client-compatibility.md)                                                          |
| VS Code integration                              | Inspection only          | Level 2 portable `.mcp.json` and editor-managed `.vscode/mcp.json` inspection (`--client-config`); adapter deferred until after MVP 6.                        | [VS Code reference](vscode.md), [client compatibility](client-compatibility.md)                                                         |
| Broader sandboxing and post-upgrade macOS checks | Planned / deferred       | Revisit comprehensive unlinked/nested/relinked client checks, narrower child OS permissions and native detached-process tracking after MVP 6 and Mac upgrade. | [Roadmap](../plans/roadmap.md#repository-access-and-sandboxing), [after a Mac upgrade](../plans/roadmap.md#after-a-mac-upgrade)         |

## Licensing, packaging and distribution

Lore's local core stays independently verifiable from a single checkout with pinned Node.js 24 and
pnpm toolchains.

| Capability                                          | Status                   | Summary                                                                                                                                                           | Source of truth                                                                             |
| --------------------------------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Open-core Apache-2.0 repository                     | Implemented (unreleased) | License the entire local core under Apache-2.0 with Stale Co. attribution in `NOTICE` and commercial/hosted offerings kept in separate repositories.              | [ADR 0012](../decisions/0012-open-core-licensing.md), [LICENSE](../../LICENSE)              |
| Private local-checkout package boundary             | Implemented (unreleased) | Keep `@staleco/lore` `"private": true` with zero runtime dependencies and automated repository boundary checks.                                                   | [ADR 0007](../decisions/0007-releases.md), [overview](../architecture/overview.md)          |
| Offline-capable static docs site and Pages workflow | Implemented (unreleased) | Five-page allowlisted static site (`site/`) with manual GitHub Pages publishing workflow (publication requires separate approval).                                | [GitHub Pages guide](../guides/github-pages.md), [site](../../site/index.html)              |
| GHCR multi-arch container image                     | Proposed                 | Non-root `node:24-slim` OCI image (`linux/amd64`, `linux/arm64`) with read-only defaults, SBOM/SLSA provenance and CI smoke tests; publication awaits acceptance. | [ADR 0013](../decisions/0013-container-distribution.md), [Dockerfile](../../Dockerfile)     |
| Public package distribution and 1.0.0 stabilization | Planned / deferred       | Stabilize CLI, registry and MCP contracts across two projects, measure performance and decide public package distribution separately.                             | [Roadmap](../plans/roadmap.md#delivery-sequence), [ADR 0007](../decisions/0007-releases.md) |

## Unstarted proposals and adoption

These initiatives have not started implementation or live rollout yet.

| Capability                                                    | Status             | Summary                                                                                                                                                     | Source of truth                                          |
| ------------------------------------------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Developer enablement skills (`/onboard`, `/learn`, `/review`) | Proposed           | Guided contributor onboarding, context-specific lessons and advisory code review grounded in project decisions; priority and release targets are undecided. | [Developer enablement](../plans/developer-enablement.md) |
| Adopter pilot and rollback (StaleHub)                         | Planned / deferred | Separately authorized pilot preserving the existing StaleHub server as rollback target, with rehearsed restoration before any retirement review.            | [Roadmap](../plans/roadmap.md#adoption-and-rollback)     |
