# Client compatibility

**Unreleased. No client is cleared for live installation.** A configuration reader, synthetic host
or successful MCP probe cannot establish how a running client routes sessions.

## Current evidence

OpenCode V2 reached **level 4: synthetic verification passed**. Installation remains preview-only.
The other five clients reached **level 2: inspection implemented**. Their active workspace is
unknown and installation and restoration are deferred.

| Client      | Inspection scope                                                       | Next evidence needed                             |
| ----------- | ---------------------------------------------------------------------- | ------------------------------------------------ |
| OpenCode V2 | [Static file, owned loader and optional snapshot by name](opencode.md) | Live SDK loading, location isolation and unload  |
| Codex CLI   | [One supplied registration](codex.md); connection unknown              | Trusted session binding and precedence           |
| Claude Code | [One file and optional initialization event by name](claude-code.md)   | Scope, worktree transitions and restoration      |
| Antigravity | [One MCP file](antigravity.md); connection unknown                     | Multi-root isolation and lifecycle per surface   |
| Cursor      | [One MCP file](cursor.md); connection unknown                          | Folder binding, extension ownership and unload   |
| VS Code     | [One portable or editor-managed file](vscode.md); connection unknown   | Forwarding, execution host and provider disposal |

## Readiness levels

Use the highest level supported by evidence for the specific surface under review. The first two
levels describe inspection. Later levels require an installation candidate.

1. **Evaluated:** the configuration scope, available signals and unresolved risks are recorded.
2. **Inspection implemented:** Lore can report sanitized registration evidence from synthetic inputs
   and distinguish missing, invalid and unknown evidence.
3. **Adapter preview:** a proposed change can be inspected without writes, including its scope,
   conflicts and recovery path.
4. **Synthetic verification passed:** disposable fixtures demonstrate binding, denial, isolation,
   repeatable publication and ownership-checked restoration. The real host remains unverified.
5. **Live verification passed:** the actual client passed all required scenarios, including closure
   and restoration, for a
   [recorded combination](../plans/client-verification.md#verification-record).
6. **Installation approved:** maintainers reviewed that evidence and enabled support only for the
   verified combination. Each installation still requires developer consent.
7. **Adoption approved:** an adopter accepted a separately authorized pilot and demonstrated
   rollback for one registration. This decision belongs to that adopter and never transfers to
   another.

## OpenCode verification gate

The candidate follows OpenCode V2's documented global plugin discovery, server `Plugin.define`,
location context and `ctx.mcp.transform` interfaces. The
[synthetic host](../../tests/helpers/adapterHost.ts) substitutes the SDK definition function. It
does not prove SDK availability in a real plugin directory, host support for the checkout's
TypeScript imports or the scope of a live transform.

The [synthetic adapter checks](../engineering/testing.md#opencode-adapter-checks) passed during
Phase 6F on macOS with Node.js 24.20.0 and pnpm 12.5.1. The candidate reviewed at `bf794be` still
requires live verification.

The [Phase 6H harness](../guides/verify-opencode.md#run-the-synthetic-check) checks the generated
loader, concurrent server sessions and restoration under a substitute SDK. This is level 4 evidence.

### MVP 3A: Node preflight

**Passed on the seventh run.** On Intel macOS 12.7.6 with Node.js 24.20.0, the developer reported
success only with the
[combined experiment](../guides/verify-opencode.md#test-entrypoint-resolution). The
[baseline](../guides/verify-opencode.md#check-the-native-boundary) remains the default. Closure and
cleanup passed on all seven runs, including the six failures reported on 2026-12-14.

1. At `c5a5621`, `probe: failed` covered several possible causes.
2. With local diagnostics, `probe: stderr` indicated an unrecognized first stderr fragment.
3. With progress markers, `probe: stderr` and `reached: none` indicated no initialization marker.
4. With Node.js 24.20.0, the sandboxed version check passed. The combined JavaScript and stdout
   check reported `phase: javascript`, `probe: stderr` and `reached: none`. Neither the TypeScript
   entrypoint nor the isolation probe ran.
5. The version check passed again. Silent JavaScript reported `phase: javascript`,
   `probe: runtime-loop` and `reached: none`. The run stopped before either output check.
6. With `profile: root-read`, the version, silent JavaScript and both output checks passed. The
   staged TypeScript launch reported `phase: typescript`, `probe: node-permission` and
   `reached: none`. The isolation probe did not run.
7. With the changes subsequently committed as `3434d73`, `profile: root-read` and
   `entrypoint: preserve-symlinks-main`, all five startup checks passed. The result was
   `phase: isolation`, `reached: child`, `probe: pass`, `closure: pass`, `cleanup: pass` and
   `outcome: pass`. The probe read the in-home control and opened it for writing. macOS denied
   attempts to open the synthetic ancestor settings for reading and writing, connect to the test
   listener and start another Node process.

Node.js 24.20.0 bundles libuv 1.52.1. Its `deps/uv/src/unix/async.c` uses a read-only open of `/` as
a placeholder descriptor when `kqueue` supports `EVFILT_USER`. Inspection of the installed Intel
binary confirmed this call in `uv__async_start`. Progress with the
[root directory exception](../guides/verify-opencode.md#test-the-root-directory-exception) supports
this explanation for the event loop failure. It does not prove which system call failed.

Node's main module loader can call `fs.realpathSync`, which inspects ancestors with `lstat`.
Skipping that lookup for the staged scripts allowed the seventh run to progress. The comparison does
not identify the operation or path denied on the sixth run.

### MVP 3B: live verification

**Blocked at level 4.** The seventh result reported `live: blocked`. The sandbox denied the Node
probe's loopback connection and child launch. OpenCode needs both capabilities for a private run.

Read-only inspection on 2026-12-15 identified the Intel macOS CLI candidate as **2.5.1** from its
embedded version and user agent. The Anomaly Innovations, Inc. signature passed strict verification.
The executable's SHA-256 is `2597d42cb7b5397ffa2616a1ddc169574b187d5bdc4aa8319d8f257ff3afb4d8`.
Recheck the executable before any authorized exercise.

In OpenCode tag `v2.5.1`, `packages/plugin/package.json` declares `@opencode/plugin` **2.5.1**. The
CLI build includes plugin runtime modules. This identifies the expected SDK, but the
[generated loader](../../src/clients/opencode/artifact.ts) has yet to resolve it in a real host. The
[isolation review](../guides/verify-opencode.md#plan-a-live-run) must also cover private storage,
service access and recovery of the server and its MCP children.

The [live runbook](../guides/verify-opencode.md#plan-a-live-run) requires separate authorization.
Verify one unpooled read-only process per eligible local `ctx.location.directory`, no access from
ineligible locations, preserved registrations and exact restoration. A private-server result does
not verify shared-service behavior.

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
