# Client compatibility

**Unreleased. No client is cleared for live installation.** A configuration reader, synthetic host
or successful MCP probe cannot establish how a running client routes sessions.

| Client      | Workspace and scope                                                                       | Status evidence                                         | Restore and readiness                                                  |
| ----------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------- |
| OpenCode V2 | Global plugin, local `ctx.location.directory`, one read-only server per eligible location | Static file, owned loader and optional snapshot by name | Synthetic restoration tested; live loading, routing and unload pending |
| Codex CLI   | One supplied registration; active workspace unknown                                       | [Launch arguments](codex.md); connection unknown        | Inspection only; installation and restore deferred                     |
| Claude Code | One explicit MCP JSON file; active workspace unknown                                      | [Optional system/init event by name](claude-code.md)    | Inspection only; installation and restore deferred                     |
| Antigravity | One explicit MCP JSON file; active workspace unknown                                      | [Launch arguments](antigravity.md); connection unknown  | Inspection only; installation and restore deferred                     |
| Cursor      | One explicit MCP JSON file; active workspace unknown                                      | [Launch arguments](cursor.md); connection unknown       | Inspection only; installation and restore deferred                     |
| VS Code     | One portable or editor-managed MCP file; active workspace unknown                         | [Format and launch](vscode.md); connection unknown      | Inspection only; installation and restore deferred                     |

## OpenCode verification gate

The candidate follows OpenCode V2's documented global plugin discovery, server `Plugin.define`,
location context and `ctx.mcp.transform` interfaces. The
[synthetic host](../../tests/helpers/adapterHost.ts) substitutes the SDK definition function. It
does not prove SDK availability in a real plugin directory, host support for the checkout's
TypeScript imports or the scope of a live transform.

Before enabling installation, a maintainer must authorize and verify the candidate in a disposable
client environment using only synthetic projects:

1. Record the exact client version, platform and Node version. Verify SDK resolution, discovery,
   transform registration and the classic handshake. Compare `/mcps` with the selected location.
2. Open two linked projects with different policies, a nested checkout and an unlinked directory.
   Check simultaneous sessions, location changes, reload and reconnection. Verify five tools,
   distinct sentinels, correct instructions and no project metadata in unrelated locations.
3. Check that a disabled or conflicting registration survives, the adapter never pools across
   locations and the client cannot enable mutations. Stop on unexpected scope or access.
4. Restore even after success. Confirm unload, connection closure, baseline configuration bytes and
   existing registrations. Record the outcome and maintainer decision without paths or logs.

Only reviewed evidence can change the
[installation gate](../../src/clients/opencode/installation.ts). Restrict support to verified client
versions and platforms. Acceptance for an adopter follows the separate
[pilot sequence](../plans/roadmap.md#adoption-and-rollback).

## Codex installation prerequisites

The [registration inspector](codex.md) checks synthetic examples of `codex mcp get NAME --json`. A
fixed user-wide launch could expose one project to other workspaces. Writing a workstation
registration to `.codex/config.toml` in a project would conflict with
[developer ownership](../architecture/configuration.md#sources-of-authority).

Before proposing installation, establish a trusted workspace signal or a developer binding scoped to
the intended session. Verify configuration precedence, nested checkouts, simultaneous projects,
cached catalogs and reconnection in an authorized disposable client. Demonstrate exact restoration
of unrelated settings and previous registrations, including after interruption. CLI evidence does
not establish compatibility with other Codex surfaces.

## Claude Code installation prerequisites

The [file inspector](claude-code.md) checks one configuration and an optional initialization event.
Two possible integration paths need separate evidence:

- **Local scope:** Claude Code stores an entry under the project's path in `~/.claude.json`. This
  keeps workstation settings outside the project. Verify path matching, scope collisions and
  restoration of the prior entry while preserving unrelated and concurrent changes.
- **Session-specific `--mcp-config`:** an explicitly supplied configuration could avoid persistent
  registration. Verify which sources load with and without `--strict-mcp-config`, including managed
  settings. Demonstrate session shutdown and removal of only owned temporary data, then check the
  original registrations.

Claude Code sets `CLAUDE_PROJECT_DIR` for stdio servers. It can retain the original directory when a
session enters another worktree. Before enabling either path, verify a trusted binding across nested
checkouts, simultaneous sessions, worktree transitions, resume and reconnection. Require a new bound
process for a change of authority. Test the handshake, read-only tools, absence of unrelated
metadata and recovery after interruption in an authorized disposable client. Lore currently creates
no Claude Code registration to restore.

## Antigravity installation prerequisites

The App, IDE and CLI share a [configuration format](antigravity.md). Verify each surface separately
before relying on its session behavior. Three possible registration paths have different risks:

- A personal entry can launch in unrelated projects. A fixed project argument would expose that
  project's metadata outside the intended checkout.
- A workspace file can be inherited or shared with teammates. Adding developer-specific paths to a
  repository conflicts with [developer ownership](../decisions/0004-ownership.md).
- A plugin can contribute namespaced servers. A plugin directory identifies the plugin, not the
  active checkout. Verify the source of any workspace signal and how the client unloads the server.

Before installation, demonstrate a trusted binding for a single project or decline ambiguous
multi-root sessions. Exercise parent configurations, duplicate names, nested repositories, added
folders, worktree changes, concurrent projects and reconnection. Check the actual handshake and
read-only tools, including after a catalog refresh. Confirm that cached schemas and instructions
from another project never appear. Require a preview, explicit consent, repeatable application and
exact restoration of owned changes after interruption, preserving unrelated registrations. Lore
currently creates no Antigravity registration to restore.

## Cursor installation prerequisites

The [Cursor inspector](cursor.md) reads a single registration file. A fixed personal registration
can expose one project's metadata in other windows. A project file can be shared with teammates.
Keep [developer settings](../architecture/configuration.md#sources-of-authority) outside the
checkout. `${workspaceFolder}` can identify the project containing `.cursor/mcp.json` without
identifying which checkout a session should use in a multi-root window.

The extension API's `vscode.cursor.mcp.registerServer` could register a server without editing
`mcp.json`. Its `unregisterServer` takes a name. Before relying on this approach, verify the
following in an authorized disposable client:

1. Establish a trusted local folder for each session or decline registration. Test nested checkouts,
   multi-root windows, worktree changes, remote windows and concurrent projects.
2. Check precedence and collisions with personal, project, team and plugin registrations, including
   disabled entries. Verify the handshake, read-only catalog and instructions after a folder change,
   reload or reconnection. Reject stale metadata from another project.
3. Require preview, explicit consent and idempotent application. Demonstrate that unloading or
   recovering after interruption closes only the owned connection and preserves unrelated or
   replaced registrations. Verify exact restoration of prior settings.

Verify each client surface and version separately. Lore creates no Cursor registration to restore.

## VS Code installation prerequisites

The [VS Code inspector](vscode.md) checks a single definition. An editor can forward eligible
definitions to Copilot. The receiving session can start its own server, and support for inputs,
environment files and sandbox settings differs. A profile, workspace folder or server name cannot
establish which process serves a request. Remote and Dev Container sessions can run on another host.

An extension could supply definitions with `vscode.lm.registerMcpServerDefinitionProvider()`. Before
using a provider, verify the following in a separately authorized disposable environment:

1. Identify a trusted checkout and execution host per session. Test multi-root windows, nested
   checkouts, worktree changes, concurrent projects and remote sessions. Decline ambiguous bindings.
2. Check native, editor, forwarded and extension registrations for name collisions, precedence,
   enablement and trust. After changes, reload and reconnection, verify five read-only tools and
   project-specific instructions with no stale metadata or shared process across projects.
3. Require preview, explicit consent and idempotent application. Verify that disposing the provider
   removes only owned definitions and closes owned sessions. Demonstrate exact restoration after
   interruption while preserving unrelated settings, registrations and working trees.

Lore creates no VS Code registration to restore.
