# Client compatibility

**Pre-1.0. No client has verified support.** A configuration reader, synthetic host or successful
MCP probe cannot establish how a running client routes sessions.

## Current evidence

OpenCode V2 reached **level 4: synthetic verification passed**. The
[global plugin](../guides/opencode-adapter.md) is available with explicit experimental consent. The
[first live read](#mvp-3n-experimental-global-installation) succeeded in Lore after `/reload`,
[concurrent reads](#mvp-6a-concurrent-reads) succeeded in Lore and synthetic Atlas without reload,
and
[second-checkout, fresh-restart, dual-consent write/edit and live restoration checks](#mvp-6b-second-checkout-restart-writes-and-restoration)
succeeded without reload. The [personal MVP](#mvp-3j-fresh-conversations) targets fresh, independent
conversations. The [reconnect check](#mvp-3g1-reconnect-protection) covers Lore startup. OpenCode
2.5.1 can [carry prior messages](#mvp-3h-session-isolation) across projects. The
[session-owned MCP proposal](#mvp-3i-session-owned-mcp) remains unmerged and does not prevent
history transfer. The [supervised session](#mvp-3c-supervised-session) remains at level 1 after a
[synthetic guard check](#mvp-3c1-session-revocation). The [embedded SDK](#mvp-3d-embedded-sdk)
stopped at level 1. The other five clients reached **level 2: inspection implemented**. Their active
workspace is unknown and installation and restoration are deferred.

| Client      | Inspection scope                                                       | Next evidence needed                             |
| ----------- | ---------------------------------------------------------------------- | ------------------------------------------------ |
| OpenCode V2 | [Static file, owned loader and optional snapshot by name](opencode.md) | Pending-call cutoff, host history isolation, SDK |
| Codex CLI   | [One supplied registration](codex.md); connection unknown              | Pre-launch checks and workspace changes          |
| Claude Code | [One file and optional initialization event by name](claude-code.md)   | Scope, worktree transitions and restoration      |
| Antigravity | [One MCP file](antigravity.md); connection unknown                     | Folder changes and session-specific MCP launches |
| Cursor      | [One MCP file](cursor.md); connection unknown                          | Folder binding, extension ownership and unload   |
| VS Code     | [One portable or editor-managed file](vscode.md); connection unknown   | Forwarding, execution host and provider disposal |

## Page guide

- [Current evidence](#current-evidence)
- [Readiness levels](#readiness-levels)
- [OpenCode verification gate](#opencode-verification-gate)
- [Codex installation prerequisites](#codex-installation-prerequisites)
- [Claude Code installation prerequisites](#claude-code-installation-prerequisites)
- [Antigravity installation prerequisites](#antigravity-installation-prerequisites)
- [Cursor installation prerequisites](#cursor-installation-prerequisites)
- [VS Code installation prerequisites](#vs-code-installation-prerequisites)

Each recorded exercise states the build, environment and remaining evidence. MVP records are
evidence history; they are not current support claims.

## Readiness levels

Use the highest level supported by evidence for the specific surface under review. The first two
levels describe inspection. Later levels require an installation candidate.

1. **Evaluated:** the configuration scope, available signals and unresolved risks are recorded.
2. **Inspection implemented:** Lore can report sanitized registration evidence from synthetic inputs
   and distinguish missing, invalid and unknown evidence.
3. **Adapter preview:** a proposed change can be inspected without writes, including its scope,
   conflicts and recovery path.
4. **Synthetic verification passed:** disposable fixtures demonstrate binding, denial, isolation,
   repeatable publication and ownership-checked restoration. Live coverage is incomplete.
5. **Live verification passed:** the actual client passed all required scenarios, including closure
   and restoration, for a
   [recorded combination](../../../docs/plans/client-verification.md#verification-record).
6. **Installation approved:** maintainers reviewed that evidence and enabled support only for the
   verified combination. Each installation still requires developer consent.
7. **Adoption approved:** an adopter accepted a separately authorized pilot and demonstrated
   rollback for one registration. This decision belongs to that adopter and never transfers to
   another.

## OpenCode verification gate

The candidate follows OpenCode V2's documented global plugin discovery, server `Plugin.define`,
location context and `ctx.mcp.transform` interfaces. The
[synthetic host](../../../tests/helpers/adapterHost.ts) substitutes the SDK definition function. It
does not prove SDK availability in a real plugin directory, host support for the checkout's
TypeScript imports or the scope of a live transform.

The [synthetic adapter checks](../../../docs/engineering/testing.md#opencode-adapter-checks) passed
during Phase 6F on macOS with Node.js 24.20.0 and pnpm 12.5.1. The candidate reviewed at `bf794be`
still requires live verification.

The [Phase 6H harness](../../../docs/guides/verify-opencode.md#run-the-synthetic-check) checks the
generated loader, concurrent server sessions and restoration under a substitute SDK. This is level 4
evidence.

### MVP 3A: Node preflight

**Passed on the seventh run.** On Intel macOS 12.7.6 with Node.js 24.20.0, the developer reported
success only with the
[combined experiment](../../../docs/guides/verify-opencode.md#test-entrypoint-resolution). The
[baseline](../../../docs/guides/verify-opencode.md#check-the-native-boundary) remains the default.
Closure and cleanup passed on all seven runs, including the six failures reported on 2026-12-14.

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
[root directory exception](../../../docs/guides/verify-opencode.md#test-the-root-directory-exception)
supports this explanation for the event loop failure. It does not prove which system call failed.

Node's main module loader can call `fs.realpathSync`, which inspects ancestors with `lstat`.
Skipping that lookup for the staged scripts allowed the seventh run to progress. The comparison does
not identify the operation or path denied on the sixth run.

### MVP 3B.3: private Node service

**Passed on 2026-12-15.** The developer ran the
[private service experiment](../../../docs/guides/verify-opencode.md#test-a-private-node-service) on
Intel macOS with Node.js 24.20.0, using `326afd4` plus the local MVP 3B changes. The
[runner](../../../tests/verification/opencode/boundary.ts) completed normal shutdown before testing
forced host loss. It reported `trial: loss`, `phase: shutdown`, `closure: pass`, `controls: pass`,
`cleanup: pass` and `outcome: pass`.

In both trials, the host and detached worker read both synthetic documents and used the scratch
file. They received denials for document and registry write opens, ancestor settings access and
connections to the TCP and Unix controls. The supervisor completed the private loopback exchange and
confirmed the reported worker group disappeared after each shutdown.

The worker identified itself before the supervisor stopped the host. The experiment did not test a
crash during spawn, client storage or project routing. No OpenCode process ran in this experiment.

### MVP 3B.3a: early host loss

**Failed on 2026-12-15.** The developer ran the
[early host loss trial](../../../docs/guides/verify-opencode.md#test-early-host-loss) on Intel macOS
with Node.js 24.20.0, using `326afd4` plus the local MVP 3B.3a changes. The result was
`trial: early-loss`, `phase: shutdown`, `closure: fail`, `controls: pass`, `cleanup: not run` and
`outcome: fail`.

The [supervisor](../../../tests/verification/opencode/serviceSession.ts) completed the loopback
exchange, independently identified the silent worker and confirmed its group existed. It could not
confirm closure. The report does not distinguish a host closure timeout, a group check error or a
missed deadline for group disappearance. It cannot establish whether a process remained alive. The
runner preserved the private tree for
[manual recovery](../../../docs/guides/verify-opencode.md#run-the-synthetic-check).

### MVP 3B.3b: shutdown diagnostics

**Native rerun passed on 2026-12-15.** The developer repeated the
[early host loss trial](../../../docs/guides/verify-opencode.md#test-early-host-loss) on Intel macOS
with Node.js 24.20.0, using `326afd4` plus the local MVP 3B.3b changes. The result was
`trial: early-loss`, `phase: shutdown`, `closure: pass`, `controls: pass`, `cleanup: pass` and
`outcome: pass`.

The supervisor independently identified the silent worker before stopping the host. It confirmed
host closure and worker group disappearance within the deadlines and removed this run's fixtures.
The trial did not cover a crash before observation finishes.

#### Deferred investigation: unconfirmed shutdown

The first run failed to confirm closure. The cause remains unknown. The successful rerun emitted no
[recovery labels](../../../docs/guides/verify-opencode.md#interpret-shutdown-failures) and cannot
establish closure for the first run. Only the
[synthetic tests](../../../tests/verification/opencode/boundary.test.ts) exercised the new failure
diagnostics.

Reopen the investigation if closure fails again or independent evidence becomes available for the
first run. On recurrence, record only the sanitized phase, recovery, controls and cleanup outcomes.
Keep the original fixtures until ownership and process closure are independently confirmed.

### MVP 3B.3c: listener ownership

**Passed on 2026-12-15.** The developer ran the
[listener trial](../../../docs/guides/verify-opencode.md#verify-listener-ownership) on Intel macOS
with Node.js 24.20.0 and the changes recorded in `cbb6381`. The result was `trial: ownership`,
`phase: shutdown`, `ownership: pass`, `closure: pass`, `controls: pass`, `cleanup: pass` and
`outcome: pass`.

The [observer](../../../tests/verification/opencode/listenerObserver.ts) confirmed that the
sandboxed Node host held the loopback listener. After connecting, it matched the host's accepted
socket to both ends of the supervisor's open connection. The supervisor then sent the disposable
challenge on that same connection and verified the reply.

The [synthetic tests](../../../tests/verification/opencode/listenerObserver.test.ts) cover
mismatched ownership, listener replacement, ambiguous connections, cancellation and timeout. The
native run did not exercise those failures or authenticate to OpenCode.

### MVP 3B.3d: private storage

**Passed on 2026-12-15.** The developer ran the
[storage trial](../../../docs/guides/verify-opencode.md#verify-private-storage) on Intel macOS with
Node.js 24.20.0 and the changes recorded in `d12a391`. The result was `trial: storage`,
`phase: shutdown`, `controls: pass`, `closure: pass`, `inventory: pass`, `cleanup: pass` and
`outcome: pass`.

The [sandboxed probe](../../../tests/verification/opencode/storageProbe.ts) confirmed that the
sandbox denied write opens on protected files. It created seven synthetic files. After the process
closed, the supervisor verified their identity, ownership and contents and removed the private tree.
The trial did not run SQLite or OpenCode.

The [control tests](../../../tests/verification/opencode/storageProbe.test.ts) simulate permission
denials. The [inventory tests](../../../tests/verification/opencode/storageInventory.test.ts)
exercise disposable files with a simulated process. They cover replacement, unexpected entries,
ownership and size changes, cancellation and missing closure. Actual client storage remains
unverified.

### MVP 3B.3e: checkout access

**Failed on 2026-12-15.** The developer ran the
[checkout trial](../../../docs/guides/verify-opencode.md#verify-checkout-access) with the changes
recorded in `bc1d105`. The result was `trial: checkout`, `phase: shutdown`, `checkout: imports`,
`closure: pass`, `controls: fail`, `cleanup: not run`, `outcome: fail` and `live: blocked`.

The staged Node process reported a failure before the metadata, protection or workspace checks. The
original `imports` label also covered startup checks, export validation and adapter construction. It
does not establish whether a file open failed or the sandbox denied access. The supervisor confirmed
closure and left the private tree for
[manual recovery](../../../docs/guides/verify-opencode.md#run-the-synthetic-check).

### MVP 3B.3f: checkout diagnostics

**Failed on 2026-12-15.** The developer repeated the checkout trial with the
[revised diagnostics](../../../docs/guides/verify-opencode.md#diagnose-checkout-failures) and the
same sandbox permissions. The result was `trial: checkout`, `phase: shutdown`, `checkout: init`,
`checkoutError: EPERM`, `operation: uv_cwd`, `closure: pass`, `controls: fail`, `cleanup: not run`,
`outcome: fail` and `live: blocked`.

The probe could not read its working directory with `process.cwd()`. It stopped before importing the
adapter or helper. This identifies the failing operation on the rerun, not the precise sandbox rule
or the cause of the first failure. Each run left its own private tree for review.

### MVP 3B.3g: empty working directory

**Passed on 2026-12-15.** The developer ran the
[empty working directory trial](../../../docs/guides/verify-opencode.md#test-an-empty-working-directory).
The result was `trial: checkout-cwd`, `phase: shutdown`, `checkout: pass`, `controls: pass`,
`closure: pass`, `cleanup: pass`, `outcome: pass` and `live: blocked`.

The staged Node probe initialized in `home/cwd`, imported the adapter and checked the protected
files. It verified both read-only launch configurations and their disposal. All four inactive
locations stayed inactive. It did not execute either command or start OpenCode. Cleanup applies only
to this run.

The [probe tests](../../../tests/verification/opencode/checkoutProbe.test.ts) use disposable
projects and simulated permission denials. The
[profile tests](../../../tests/verification/opencode/checkoutProfile.test.ts) compare the reviewed
file list with the runtime imports and simulate both launches, source replacement, cancellation and
unconfirmed closure. They also check that an unexpected entry in the working directory prevents
cleanup.

### MVP 3B.3h: sandboxed MCP sessions

**Passed on 2026-12-16.** The developer ran the
[two-server trial](../../../docs/guides/verify-opencode.md#verify-sandboxed-mcp-sessions) on Intel
macOS with Node.js 24.20.0, using `bc1d105` plus the local MVP 3B.3f–3B.3h changes. The result was
`trial: mcp`, `phase: shutdown`, `mcp: pass`, `controls: pass`, `closure: pass`, `cleanup: pass`,
`outcome: pass` and `live: blocked`.

The supervisor started two real Lore servers in `home/cwd` with separate sandbox profiles,
`--workspace` and `--read-only`. Neither needed `--preserve-symlinks-main`. Both sessions completed
initialization and discovery before either read `common.md`. Each advertised the five read tools,
returned its own category choices and document content, and rejected direct `write_doc` and
`edit_doc` calls in read-only mode. Both processes closed cleanly. The supervisor rechecked the
sources and fixtures before removing this run's tree.

The [automated tests](../../../tests/verification/opencode/mcpTrial.test.ts) simulate the processes
and use Lore's MCP dispatcher with synthetic policies. They check the grants and reject mixed
category choices, incorrect document content, successful mutations, changed fixtures and uncertain
closure.

### MVP 3B.3i: live readiness review

**Blocked at level 4 on 2026-12-16.** The
[source review](../../../docs/plans/opencode-isolation.md#live-readiness-review) identified two
differences from the passing trial. OpenCode chooses the workspace as the default child working
directory and starts the children itself. The supervisor has no demonstrated way to account for
every detached child if the host dies during launch. The trial also did not establish that the host
can preserve separate grants or forward direct calls to hidden tools. Review those gaps before
building a live driver. No OpenCode process ran as part of this review.

### MVP 3B.3j: pause live verification

**2026-12-16 · Level 4.** This review deferred installation for OpenCode 2.5.1. Its plugin MCP
interface can change registrations and request a reload. Neither operation supplies a child handle
or the negotiated exchange. The
[MCP App route](../../../docs/plans/opencode-isolation.md#what-the-client-can-establish) also
rejects missing tools before Lore sees the call. The reviewed interfaces do not resolve the three
[original gaps](../../../docs/plans/opencode-isolation.md#live-readiness-review). The earlier
shutdown investigation remains [deferred](#deferred-investigation-unconfirmed-shutdown).

### MVP 3B: live verification

**MVP 3B.4 remains blocked at level 4.** All native Node experiments reported `live: blocked`.

Read-only inspection on 2026-12-15 identified the Intel macOS CLI candidate as **2.5.1** from its
embedded version and user agent. The Anomaly Innovations, Inc. signature passed strict verification.
The executable's SHA-256 is `2597d42cb7b5397ffa2616a1ddc169574b187d5bdc4aa8319d8f257ff3afb4d8`.
Recheck the executable before any authorized exercise.

In OpenCode tag `v2.5.1`, `packages/plugin/package.json` declares `@opencode/plugin` **2.5.1**. The
CLI build includes plugin runtime modules. This identifies the expected SDK, but the
[generated loader](../../../src/clients/opencode/artifact.ts) has yet to resolve it in a real host.
The [checkout trial](../../../docs/plans/opencode-isolation.md#check-adapter-and-registry-access)
addresses Lore's imports and workspace checks. The
[isolation review](../../../docs/guides/verify-opencode.md#plan-a-live-run) must also cover
client-created files, service access and recovery of the server and its MCP children.

The [private server design](../../../docs/plans/opencode-isolation.md#verify-the-private-connection)
requires the driver to verify each OpenCode connection before authentication. It must also account
for children even if the server dies before reporting them. The
[synthetic tests](../../../tests/verification/opencode/boundary.test.ts) preserve the private tree
when worker identity is unknown.

The [live runbook](../../../docs/guides/verify-opencode.md#plan-a-live-run) requires separate
authorization. Verify one unpooled read-only process per eligible local `ctx.location.directory`, no
access from ineligible locations, preserved registrations and exact restoration. A private-server
result does not verify shared-service behavior.

Only reviewed evidence can change the
[support level](../../../src/clients/opencode/installation.ts). Restrict support to verified client
versions and platforms. Acceptance for an adopter follows the separate
[pilot sequence](../../../docs/plans/roadmap.md#adoption-and-rollback).

### MVP 3C: supervised session

**2026-12-16 · Level 1: evaluated.** Reviewed Lore `8039663` and the
[OpenCode 2.5.1 candidate](#mvp-3b-live-verification) for Intel macOS 12.7.6. This was a source
review only. Paths below are relative to `packages/` at OpenCode revision
`d98c6c183c72d0f9aa66108721b2a27c04936df2`.

- **Native tools.** `plugin/src/promise/adapter.ts` exposes `ctx.tool.transform` and wraps the
  plugin's executor. `core/src/plugin/host.ts` supplies the plugin location and `ctx.session.get`.
  The call context in `schema/src/tool.ts` supplies a session ID but no directory. The plugin
  location alone cannot identify the calling session.
- **Session lifetime.** `server/src/handlers/session.ts` falls back to the process directory on root
  session creation without a location. `core/src/session.ts` can return an existing session for a
  supplied ID. `core/src/session/move.ts` can move an idle session immediately or queue a move for
  an active one. `core/src/session/execution.ts` continues execution under the same ID. The hooks in
  `plugin/src/promise/session.ts` provide no pre-move veto. An unrestricted interactive session
  cannot meet the proposed fixed-workspace requirement on this evidence.
- **Revocation.** `core/src/tool.ts` captures executors in a per-request map. Removing a transform
  does not revoke an earlier snapshot. The executor must check a revocable binding, including after
  waiting for a response.
- **Private host.** `cli/src/server-process.ts` reports a URL on stdout and waits for stdin closure
  in stdio mode. Those streams do not implement a plugin channel.
  `core/src/session/model-request.ts` accepts a response from the `http.request` hook before calling
  the HTTP handler. A scripted HTTP response could exercise tool dispatch without a provider
  connection. It does not cover WebSocket traffic or enforce network isolation.

The [proposed launcher](../../../docs/decisions/0011-supervised-opencode.md) would own both
children, assign separate grants and observe MCP directly. Enforcing one session, carrying a private
channel through the packaged runtime and starting the host within the sandbox remain unverified.

### MVP 3C.1: session revocation

**Eight focused tests passed · supervised session remains at level 1.** The
[guard tests](../../../tests/verification/opencode/sessionGuard.test.ts) used the real registry
resolver and document engine with disposable Atlas and Meridian workspaces. An in-memory channel
held back the result of reading `common.md`. Disposing Atlas released its caller without content
before delivery and prevented a captured executor from sending another request. Meridian still
returned its own content.

The tests also covered cancellation and reopening, caller and location changes, overlapping reads,
selector overrides, mutations, unlinked and invalid workspaces, remote and inherited sessions and
channel errors. Neither OpenCode nor a separate MCP process ran. The
[stopping condition](../../../docs/plans/opencode-isolation.md#synthetic-revocation-check) applies:
rejecting an observed change does not demonstrate that the host prevents moves or isolates the
channel.

### MVP 3D: embedded SDK

**2026-12-16 · Level 1: evaluated.** Reviewed `@opencode/sdk` at the
[same 2.5.1 revision as MVP 3C](#mvp-3c-supervised-session). No SDK installation or runtime trial
took place. Paths below are relative to OpenCode's `packages/` unless noted.

- **Terminal connection.** The [SDK](https://opencode.ai/docs/build/sdk/) runs the router in memory.
  `sdk/src/internal/promise.ts` passes `host.fetch` to the client. Its base URL has no listener.
  Both `default.ts` and `mini.ts` in `cli/src/commands/handlers/` resolve a server endpoint through
  `cli/src/services/server-connection.ts`. `--server` needs a reachable endpoint and `--standalone`
  starts a separate server. Neither accepts the embedded client.
- **Workspace and history.** `sdk/README.md` and `sdk/test/instances.test.ts` describe plugin
  instances cached by application key and current location. Selection does not restrict session APIs
  or isolate plugin storage. A move updates the existing session in `core/src/session/projector.ts`
  without clearing its messages. Even if the new location gets no Lore tools, earlier replies can
  remain in the conversation.
- **Lifetime.** The default in-memory database avoids recovery from a previous host. A persistent
  database can restore sessions and reconstruct plugins. `sdk/src/internal/fetch.ts` aborts tracked
  requests, waits for them to settle and disposes the runtime on close. That does not enforce a
  shutdown deadline or confirm that a separate Lore process exited.
- **Runtime.** `core/package.json` selects a Node SQLite implementation.
  `sdk/script/verify-package.ts` checks Node imports, and the repository's
  `.github/workflows/check-test.yml` runs that package check on Linux with Node 24. This does not
  establish SDK startup on Intel macOS 12.7.6.
  [Node 24.20.0's platform table](https://github.com/nodejs/node/blob/v24.20.0/BUILDING.md#platform-list)
  lists macOS 13.5 or later for x64. The earlier [local Node trials](#mvp-3a-node-preflight)
  establish only the operations exercised there.

An external host could own the SDK dependency. Adding it to Lore, even as an optional dependency,
would conflict with the [package boundary](../../../tests/boundaries/repository.test.ts) and require
[runtime review](../../../docs/decisions/0003-runtime.md). The
[isolation plan](../../../docs/plans/opencode-isolation.md#embedded-sdk) records why an external
host still falls short and what would justify reconsideration.

### MVP 3E: ordinary startup

**2026-12-16 · Global plugin remains at level 4.** Reviewed Lore `8039663` and the
[OpenCode 2.5.1 source](#mvp-3c-supervised-session). No client ran. OpenCode paths below are
relative to `packages/`.

- **Registration.** The [CLI](https://opencode.ai/docs/cli/) normally uses a shared background
  server. `cli/src/services/server-connection.ts` also supports a standalone server. The
  [plugin location](https://opencode.ai/docs/build/plugins/server/#context) identifies where the
  plugin loaded, not every session it can access. Lore's
  [adapter](../../../src/clients/opencode/plugin.ts) verifies the local directory at setup, skips an
  existing `lore` entry and captures that directory for transform replay. The
  [launch](../../../src/clients/opencode/launch.ts) includes the directory as `--workspace`, forces
  `--read-only` and uses `protocol: "legacy"` and `pool: false`.
  [Separate connections](https://opencode.ai/docs/mcp-servers/#shared-connections) are per
  directory, not per conversation. The child resolves the mapping again before initialization.
- **Saved metadata.** `core/src/mcp/index.ts` loads saved tools before connecting and can use
  retained instructions. `core/src/mcp/resilience.ts` keys local listings by workspace ID, command,
  environment and working directory. OpenCode also looks up a key without the working directory.
  Neither key includes the contents of Lore's registry or policy. The upstream
  `core/test/mcp/resilience-cache.test.ts` exercises reuse before connection with `legacy`.
- **Same path, new link.** Different directory arguments distinguish Atlas from Meridian. But if a
  checkout moves from Atlas to Meridian in the registry, the command and environment can stay
  identical. A new session could receive Atlas's category choices or instructions while Meridian
  connects. This is a source-level risk, not an observed disclosure. A failed connection or a later
  correct result cannot rule it out.
- **Conversation lifetime.** The [move behavior](#mvp-3c-supervised-session) and
  [retained history](#mvp-3d-embedded-sdk) also apply to ordinary startup. A session ID in
  [call metadata](https://opencode.ai/docs/mcp-servers/#context) cannot authorize a workspace or
  protect metadata sent before the first call.

The [personal-use review](../../../docs/plans/opencode-isolation.md#personal-use) sets the next
evidence needed. The
[live readiness gaps](../../../docs/plans/opencode-isolation.md#live-readiness-review) still block
the proposed private trial.

### MVP 3F: cache identity

**2026-12-16 · Source review only, level 4 unchanged.** Reviewed Lore `8039663` and the
[pinned OpenCode 2.5.1 source](#mvp-3c-supervised-session). Changing the configured environment
separates saved listings. It does not revoke an active registration. Paths below are relative to
OpenCode's `packages/core/`.

- **Startup.** `src/mcp/index.ts` uses `savedKeys` for both reads and writes. The local keys with
  and without `cwd` both include the configured `environment` through `src/mcp/resilience.ts`.
  Changing only an inherited shell variable cannot reliably change those keys. In the upstream
  `test/mcp/resilience-cache.test.ts`, changing a configured environment value leaves the tool list
  empty until the new connection succeeds. The test uses a fake server and was not run in Lore.
- **Reload and replacement.** `src/state.ts` replays registered transforms on reload.
  [Lore's setup](../../../src/clients/opencode/plugin.ts) captures the verified directory once.
  Replaying that callback does not read the registry again. `reconcile` in `src/mcp/index.ts` keeps
  an equal configuration with unchanged identity. A changed environment causes replacement: OpenCode
  stops the old connection, loads any matching saved listing and starts the new connection. Removing
  an entry does not erase its saved listings.
- **Reconnect.** `restart` retains a snapshot on the same entry. A dropped connection or failed
  retry can retain tools and instructions in memory (`src/mcp/lifecycle.ts`). No new plugin setup is
  required. If the checkout was relinked, [Lore startup](../../../src/mcp/startup.ts) can resolve
  Meridian under the registration that previously served Atlas. If unlinked, startup fails before
  initialization, but that cannot withdraw metadata OpenCode already holds.
- **Dispatch.** `src/tool/mcp.ts` passes a server name and tool name to `MCP.callTool`. For a
  configured server, `src/mcp/index.ts` looks up the connection by name at call time. A previously
  captured `lore` tool has no cache identity to compare with a replacement. Changing the saved key
  alone cannot prove an old request will miss the new server.

These are possible failure paths, not observed disclosures. The
[cache isolation decision](../../../docs/plans/opencode-isolation.md#cache-identity) distinguishes a
fresh setup from a reconnect and defines the evidence needed before implementation.

### MVP 3G.1: reconnect protection

**2026-12-16 · Synthetic host and disposable Node processes, level 4 unchanged.** The
[plugin tests](../../../src/clients/opencode/plugin.test.ts) verify that transform replay keeps the
original assertion. In [process tests](../../../tests/isolation/adapterIsolation.test.ts), relinking
Atlas to Meridian blocked both a delayed first launch and a retry before any protocol output. Fresh
setup reached Meridian. The earlier cache review describes the launch before this check. No live
client or native sandbox ran for this change. OpenCode can still retain old metadata or route a
captured call by name to a replacement registration when both use the same name.

### MVP 3H: session isolation

**2026-12-16 · Global plugin preview, level 4.** Reviewed the
[pinned 2.5.1 source](#mvp-3c-supervised-session) under `packages/` and exercised a substitute host
with disposable Lore servers. No real OpenCode process or native sandbox ran for this change.

- **Registration and dispatch.** `core/src/tool/mcp.ts` captures the server name.
  `core/src/mcp/index.ts` looks it up at invocation. A removed name misses the new registration. An
  attached client can shadow the same name. The editor sees configured entries, not every possible
  attachment or later transform. `core/src/tool/runtime.ts` normalizes punctuation. The
  [plugin tests](../../../src/clients/opencode/plugin.test.ts) cover fresh names, replay, collisions
  and disposal. The salt in the command, not the server name, separates saved listings.
- **Tool checks.** `plugin/src/promise/adapter.ts` bridges `tool.transform` executor updates,
  cancellation and permission evaluation. `core/src/state.ts` replays transforms in registration
  order. `core/src/tool.ts` can reuse captured executors and skip `execute.before` on resumed Code
  Mode calls. The preview requests direct tools and uses the
  [permission and execution checks](../architecture/client-integrations.md#opencode-session-checks)
  together. `core/src/permission.ts` can map a nested request to its parent's call ID. A mismatched
  ID fails the guard. Live transform order, permissions, prompts and effective tool IDs are
  unverified.
- **Session observations.** `core/src/session.ts` publishes creation with a location.
  `protocol/src/groups/session.ts` exposes the directory but omits the workspace ID from the public
  lookup. The adapter also checks the setup location and creation event. `core/src/session/move.ts`
  accepts idle and queued moves. `core/src/session/projector.ts` updates location without clearing
  messages and copies settled history on fork. `plugin/src/promise/session.ts` offers no pre-move
  veto. Seeing an event or checking a directory twice cannot prove continuous location ownership.
- **Disclosure before and after execution.** `core/src/mcp/instructions.ts` builds shared guidance
  from the tool snapshot. Removing direct definitions from a request cannot retract that guidance,
  retained reconnect metadata, prior messages or a result already returned to the host. The
  [session tests](../../../src/clients/opencode/session.test.ts) exercise observed retirement,
  denial and cancellation. The [process test](../../../tests/isolation/adapterIsolation.test.ts)
  holds an Atlas reply, retires the registration and verifies independent Meridian access after
  relinking. It models the callback boundary, not host delivery.

**Decision at MVP 3H:** the
[original requirements](../../../docs/plans/opencode-isolation.md#session-isolation) were unmet. A
successful read on a private server would not resolve the history transfer.

### MVP 3I: session-owned MCP

**2026-12-16 · Level 1: source review only.** Compared Lore `a8055bd`, the
[2.5.1 release](#mvp-3c-supervised-session) and open
[OpenCode PR #64362](https://github.com/anomalyco/opencode/pull/64362) at
`269a66ada0ce08a899b9ff77ff1e07be59375fb5`. The PR changes how a client attaches tools to OpenCode.
It does not change the scope of a configured local server. Paths below are relative to `packages/`
at the PR revision. Upstream tests were inspected, not run.

- **Connection.** `protocol/src/groups/session.ts` proposes a WebSocket at
  `/api/experimental/session/:sessionID/client-mcp`. The connecting application serves MCP, one
  JSON-RPC message per text frame. `server/src/handlers/client-mcp.ts` resolves the stored session
  and rejects a conflicting directory. Browser tickets are single-use and scoped to the name,
  session, directory and workspace ID (`core/src/pty/ticket.ts`). None verifies a Lore binding. The
  route is absent in 2.5.1. Even on the branch, `client/src/mcp.ts` builds the directory-wide
  `/api/experimental/client-mcp` URL. The PR adds no automatic terminal attachment.
- **Visibility.** `core/src/session/context.ts` selects tools by session ID. `core/src/tool.ts` adds
  them to a copy of the base registry after its transforms. Lore's existing tool transform cannot be
  assumed to wrap them. `core/src/tool/mcp.ts` checks the generated permission action and defaults
  to Code Mode. `server/test/client-mcp.test.ts` checks that another session in the same directory
  keeps its baseline catalog across attach, disconnect and reconnect. It also checks same-name
  clients in different sessions, permission denial and ticket reuse.
- **Replacement.** `core/src/mcp/index.ts` checks the caller against the captured owner and looks up
  the newest connection for that owner and name. A missing owner connection fails without falling
  back to a directory server. But `core/test/mcp-attach.test.ts` explicitly routes an old snapshot
  to an identical replacement under the same owner and name. Closing the newest socket can expose an
  earlier connection on the stack. A session ID alone cannot pin one activation.
- **History.** The handler subscribes before resolving the session and queues socket closure on move
  or deletion. The server test checks that moving away and back leaves the old attachment absent and
  a sibling connected. This is not a move veto or a check at result delivery.
  `core/src/session/projector.ts` changes location without clearing messages. Forks copy settled
  messages and inherit instruction state from `core/src/session.ts`. Resuming the same ID does not
  establish empty history.
- **Instructions.** On this branch `Mcp.instructions()` reads configured servers, not the
  session-owned tools. The release handles attached and retained instructions differently.
  [Issue #71634](https://github.com/anomalyco/opencode/issues/71634) reports stale instructions from
  an offline configured remote server on Windows desktop 2.5.1. An
  [upstream response](https://github.com/anomalyco/opencode/issues/71634#issuecomment-7765413890)
  describes intentional retention for up to 30 days. This is separate from the proposed socket path
  and is not a reproduction on the Mac. Recheck both paths on any eventual release.

**Decision:** keep the global preview at level 4. The
[integration assessment](../../../docs/plans/opencode-isolation.md#session-owned-mcp) explains why
even a merge would not qualify the existing terminal for daily use.

### MVP 3J: fresh conversations

**2026-12-16 · Scope change only, level 4 unchanged.** The global plugin now targets fresh local
conversations in independently linked checkouts. Moving, forking or resuming an existing
conversation across projects is outside the personal MVP. OpenCode can retain earlier content even
if Lore denies further calls.
[Start a new conversation](../guides/opencode-adapter.md#keep-projects-separate) in the destination.
Revisit [history transfer](../../../docs/plans/roadmap.md#live-project-switching) after MVP 6.

Wrong-project metadata, history or replies in a **fresh** conversation still block support. The
[first read](../../../docs/plans/client-verification.md#first-opencode-read) awaits evidence of
child ownership and confinement on the existing Mac. No live result follows from this change.

### MVP 3K: first read feasibility

**2026-12-16 · Source review only.** Reviewed Lore `a8055bd` with the local MVP 3I–3J documentation,
Node 24.20.0 and the [pinned OpenCode 2.5.1 source](#mvp-3c-supervised-session) for Intel macOS
12.7.6. No native probe or client ran. OpenCode paths below are relative to `packages/`.

- **Original parent.** In Apple's
  [XNU source](https://github.com/apple-oss-distributions/xnu/tree/xnu-8020.140.41/bsd),
  `kern/kern_proc.c` sets `p_puniqueid` in `pinsertchild`. `sys/proc_internal.h` says it survives
  reparenting. `sys/proc_info.h` places `PROC_PIDUNIQIDENTIFIERINFO` behind `PRIVATE`.
  `kern/proc_info.c` reads that identity for a supplied PID. Its `PROC_PPID_ONLY` filter uses the
  current parent for ordinary processes. Node's `ChildProcess.pid` identifies the directly launched
  host, not a detached grandchild. The
  [observer](../../../tests/verification/opencode/processObserver.ts) still needs a live host to
  find the worker. The private query cannot replace a spawn record.
- **Launch.** `core/src/mcp/stdio.ts` extends the environment and receives the handle after spawn.
  `util/src/cross-spawn-spawner.ts` defaults to detached on macOS and tracks groups in a `spawn`
  callback inside the host. `cli/src/server-process.ts` removes both password variables in stdio
  mode. That does not restrict filesystem or process permissions. `schema/src/mcp.ts` offers no
  per-child sandbox setting. Lore's
  [passing profiles](../../../tests/verification/opencode/checkoutProfile.ts) applied to
  supervisor-launched children with an empty working directory. The plugin launch uses the workspace
  instead.
- **Handshake.** `core/src/mcp/client.ts` stores `getNegotiatedProtocolVersion()` internally.
  `MCP.servers` in `core/src/mcp/index.ts` and `GET /api/mcp` expose status, not the agreed
  revision. `protocol: "legacy"` selects the handshake, not a particular version. Lore supports
  [multiple revisions](../../../src/mcp/initialize.ts).
- **Dispatch.** `core/src/tool/mcp.ts` uses `Permission.invocation(context)` for a normal tool. The
  MCP App route instead calls `appCall` without that tool source or Lore's wrapper. The
  [dispatch guard](../../../src/clients/opencode/session.ts) denies an unmatched generated action.
  Do not disable it for a trial.
- **Offline model.** `plugin/src/promise/session.ts` allows an HTTP response in `http.request`.
  `core/src/session/model-request.ts` uses it before sending the request and passes tool calls to
  the executor. This could exercise normal dispatch without provider traffic. It still requires an
  HTTP model that initializes offline, a compatible response format and independent network denial.
  The hook does not cover WebSocket traffic or prove that the terminal works.

**Decision:** keep the global preview at level 4. Retain the
[two-call trial](../../../docs/plans/client-verification.md#first-opencode-read) for a candidate
that can demonstrate
[ownership, confinement and negotiation](../../../docs/plans/opencode-isolation.md#global-plugin-preview).
Defer the private OS interface. No additional history controls are required for this trial.

### MVP 3N: experimental global installation

**2026-12-16 · Developer-reported live read passed after reload. Level 4.** The developer installed
the global plugin on macOS and then linked the Lore checkout read-only. The independent CLI probe
verified the binding and reported five read-only tools. Its protocol result applies only to that
probe.

- **Initial discovery:** `/mcps` did not list Lore. After `/reload` the developer saw the server.
  The cause is unknown. See the
  [first-link workaround](../guides/opencode-adapter.md#check-evidence).
- **Assistant read:** the OpenCode terminal showed `describe_docs`, `search_docs` and `read_doc` on
  the same generated Lore server. The search for `ownership` in `decisions` found
  [ADR 0004](../../../docs/decisions/0004-ownership.md). The assistant read and correctly cited
  `decisions/0004-ownership.md`. No other tools appeared in the trace.

This was one personal conversation using Lore's own docs. The exact live client and SDK builds were
not recorded. [CLI tests](../../../src/cli/client.test.ts) cover repeat installation, conflicts and
restoration in disposable homes. At MVP 3N, discovery without reload, concurrent routing, client
negotiation, process closure and live restoration remained unverified; see
[MVP 6A](#mvp-6a-concurrent-reads) below for subsequent discovery without reload and concurrent read
results.

### MVP 6A: concurrent reads

**2026-12-16 · Developer-reported concurrent reads passed without reload. Level 4.** With the global
plugin already installed on macOS (`opencode v2.5.1` CLI, Node.js 24.20.0), the developer kept the
Lore checkout linked read-only and registered a separate synthetic Atlas project read-only with the
[example policy](../architecture/configuration.md#example-policy) and a distinct
`decisions/0004-ownership.md` ("Map ownership", assigning the base map to the cartography team).
Independent CLI probes verified both read-only bindings with five read-only tools and protocol
`2025-06-18`; those probe results apply only to the CLI probes.

- **Initial discovery:** starting ordinary `opencode` in each directory listed a distinct generated
  `lore_` server in `/mcps` on first launch with no `/reload` required.
- **Paired reads:** in fresh `/new` conversations open concurrently, each terminal called only its
  own generated server's `search_docs` and `read_doc` for `ownership` in `decisions`. Lore matched
  four decision files and read [ADR 0004](../../../docs/decisions/0004-ownership.md) ("Project and
  developer ownership"). Atlas matched one decision file and read its synthetic
  `decisions/0004-ownership.md` ("Map ownership"). No non-Lore or write tools appeared.
- **Repeat read:** returning to the Lore conversation while Atlas remained open (without reloading,
  relinking or switching projects) repeated `read_doc` on Lore's original server and returned the
  original ADR 0004 content.

The runtime SDK build was not recorded, and live MCP protocol negotiation was not observed directly.
Support stays at level 4. See [MVP 6B](#mvp-6b-second-checkout-restart-writes-and-restoration) below
for subsequent second-checkout, restart, dual-consent write and live restoration observations.

### MVP 6B: second checkout, restart, writes and restoration

**2026-12-19 · Developer-reported second checkout, fresh restart, dual-consent create and live
restoration passed. Level 4.** Tested on Intel macOS `12.7.6` (`x86_64`) with `opencode v2.5.1` CLI,
Node.js `24.20.0`, pnpm `12.5.1` and Lore `9e349a4` (following `7def940`).

- **APFS receipt reboot finding:** before the run, `lore status --platform opencode` reported
  `conflict` / `blocked` on the unchanged Dec 16 global plugin because macOS APFS shifted ephemeral
  `st_dev` across a reboot while `ino`, `birthtimeNs` and all bytes of `lore.ts` stayed identical.
  Updating ownership receipts (`9e349a4`) to emit `version: 2` (`ino:birthtimeNs`) while accepting
  strict `version: 1` receipts across consistent `st_dev` shifts restored `installed` / `eligible`
  status without manual file deletion.
- **Second checkout and fresh restart:** linking a second independent disposable directory (with no
  local `docs/`) to synthetic Atlas passed all three independent read-only CLI probes (`lore`,
  primary synthetic checkout and second checkout: `lore 0.0.0`, protocol `2025-06-18`, 5 read-only
  tools). Two concurrent ordinary `opencode v2.5.1` terminals in Lore and the second synthetic
  checkout discovered distinct `lore_` servers on first launch with **no `/reload`**, spawned
  distinct `--read-only --expect-binding` `src/mcp/server.ts` processes, returned distinct
  `decisions/0004-ownership.md` documents via Lore MCP tools only, and persisted automatic selection
  across a full exit and fresh restart with **no `/reload`** and no relinking.
- **Write denial and dual-consent synthetic writes:** the OpenCode global plugin launched servers
  strictly `--read-only` and left synthetic primary documents untouched. In a separate disposable
  writable registration (`readOnly: false`), direct stdio MCP without `--read-write` advertised 5
  tools and rejected `write_doc` (`Tool disabled in read-only mode.`), leaving the denied target
  absent; launching with `--read-write` advertised 7 tools and created synthetic Markdown via
  `write_doc`. A follow-up standalone run of
  `node tests/verification/mcp/dualConsentWrite.ts --synthetic` on the same machine passed all four
  steps (`fixtures`, `readOnlyDenial`, `dualConsentWrite` covering `write_doc`, overwrite refusal,
  `edit_doc` and `replaceAll`, and `cleanup`).
- **Process closure and live restoration:** closing one OpenCode terminal while the Lore terminal
  remained open left both Lore MCP processes running under OpenCode's shared service (in-flight
  pending-call cutoff was not exercised). After exiting OpenCode and running `lore restore opencode`
  (preview) and `lore restore opencode --apply`, both Lore MCP processes exited cleanly, repeating
  `lore restore opencode --apply` returned `OpenCode adapter already absent.`,
  `lore status --platform opencode` reported `absent` / `unnecessary`, and reopening `opencode`
  confirmed no `lore_` server in `/mcps` while preserving `opencode.json` and the registry.

Support remains at **level 4 (experimental)**. Promoting OpenCode beyond level 4 still requires
in-flight pending-call cutoff during live session closure, host-level cross-project history
isolation on moves and forks, recorded SDK build evidence and isolated harness prerequisites under
[After a Mac upgrade](../../../docs/plans/roadmap.md#after-a-mac-upgrade).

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

### MVP 4A: Codex CLI feasibility

**2026-12-16 · Level 2.** The local CLI has a candidate for one explicitly selected workspace.
Automatic selection on ordinary Codex startup remains unproven. This review used the Codex source
tag `rust-v0.178.0` (`1009efd55b938f3e7c7e04d2ca19e4e54b2d389d`). Paths below are relative to
`codex-rs/`. No installed build or running session was checked.

- **Workspace.** `core/config.schema.json` gives `projects.<path>` a trust level, not a per-project
  MCP command. `core/src/session/mcp_runtime.rs` supplies a fallback directory from the session
  configuration. `rmcp-client/src/stdio_server_launcher.rs` prefers the server's configured `cwd`.
  Neither the child directory nor the [registration export](codex.md#scope-and-limits) establishes
  the intended workspace. The reviewed `initialize` request in `codex-mcp/src/rmcp_client.rs` does
  not supply a trusted root before
  [Lore binds](../architecture/configuration.md#resolution-contract).
- **Precedence.** For ordinary local settings, CLI overrides take precedence over trusted project
  files (closest wins), then the selected profile and user settings. Managed restrictions still
  apply. `config/src/loader/mod.rs` and `config/src/merge.rs` show why winning a field is
  insufficient: tables merge recursively. Overriding a command and arguments can retain an older
  `env`, `cwd` or `environment_id`. `cli/src/mcp_cmd.rs` omits the environment ID from the JSON
  export. Refuse a collision or unknown effective launch instead of merging into it.
- **Concurrent sessions.** `codex-mcp/src/connection_manager.rs` can defer startup using a cached
  catalog and considers pooling for local discovery outside legacy mode. The stdio fingerprint in
  `codex-mcp/src/tool_catalog_cache.rs` includes arguments. Different workspace arguments can
  distinguish entries, but a registry change at the same path need not change those arguments.
  Require independent connections, fresh catalogs and actual reads after reconnect or relinking.
  Check that an unlinked checkout receives no cached instructions, categories or tools.

**Smallest candidate, not implemented.** For one fresh local `codex exec` invocation, a trusted
launcher could take one explicit absolute directory and use it for both Codex `--cd` and Lore
`--workspace`. `utils/cli/src/shared_options.rs` defines `--cd`; `exec/src/lib.rs` passes CLI
overrides and a default directory to the embedded server. Evaluate a launch-only `--config` override
for a new local stdio entry with a trusted Node executable, the
[Lore server](../../../src/mcp/server.ts), the intended registry and `--read-only`. Never change
project trust or write a shared registration. Exclude resume, worktree creation, extra roots, remote
execution and additional overrides. The interactive CLI and editors need their own evidence.

Before execution, establish how to verify the effective entry and prevent reuse in another
workspace. A separate `mcp get` cannot do this. Require
[isolated verification](../../../docs/plans/client-verification.md) of the actual protocol, routing,
denials, child lifetime and restoration. If the effective launch cannot be established before
disclosure, stop at inspection.

### MVP 4B: synthetic Codex launch preview

**2026-12-16 · Passed for Lore only. Codex remains at level 2.** The
[test helper](../../../tests/verification/codex/launch.ts) models a fresh local `exec --cd PATH`
invocation with empty settings. It verifies one absolute directory against the disposable registry
and uses the same directory for `--cd` and `--workspace`. The in-memory `mcp_servers.lore` proposal
specifies the running Node executable, Lore entrypoint, `--read-only` and the fixture's
`XDG_CONFIG_HOME`. It does not serialize TOML, start Codex or publish a registration.

The [focused tests](../../../tests/verification/codex/launch.test.ts) compare each proposed launch
with the [registration inspector](codex.md) and bind two Lore sessions in process. Each reads its
own `common.md`. Unlinking prevents a new preview. After relinking, only a new session uses the new
mapping. An unlinked nested checkout cannot inherit its parent's link.

Invalid invocations, unknown hosts and any nonempty settings yield `refused`. Failed workspace or
policy checks yield `inactive`. Neither outcome includes launch data. An empty baseline is a fixture
assumption. Before proposing a real adapter, determine how to establish the effective local command,
environment and workspace before Codex starts a server or exposes cached tools. The preview cannot
establish that a later launch still resolves to the same project.

### MVP 4C: Codex configuration isolation

**2026-12-16 · Pause at level 2.** A fresh `codex exec` process isolates one in-memory tool cache.
It does not establish the [preview's empty settings](#mvp-4b-synthetic-codex-launch-preview). The
interactive CLI adds a second risk: a fixed Lore workspace can outlive the directory it was chosen
for. This is a [source review](#mvp-4a-codex-cli-feasibility) of `rust-v0.178.0`, with paths
relative to `codex-rs/`. No Codex process ran.

**One invocation.** `exec/src/lib.rs` passes the working directory and CLI overrides to an embedded
server. `--ignore-user-config` skips the user file, while `config/src/loader/mod.rs` checks project
settings separately. Trusted project files can still contribute MCP settings. `--ephemeral` controls
session persistence and `--ignore-rules` concerns execution policy. Neither isolates MCP
configuration. Do not use `--trust` to make the trial work: it saves a trust decision.

`config/src/state.rs` merges enabled layers. For example, an existing `mcp_servers.lore.env` can
retain other keys when the preview supplies `XDG_CONFIG_HOME`. For local stdio,
`utils/pty/src/child_command.rs` clears the inherited environment. `rmcp-client/src/utils.rs` builds
a new one from defaults, selected `env_vars`, certificate settings and explicit `env`, then filters
restricted names. The proposed registry path alone cannot verify that environment.
`core/src/config/mod.rs` also applies managed requirements and collects plugin registrations;
`codex-mcp/src/catalog.rs` resolves competing entries.

**Cached tools.** `core/src/mcp.rs` creates a connection pool and tool cache for an MCP manager.
`core/src/thread_manager.rs` can share that manager across threads. The cache in
`codex-mcp/src/tool_catalog_cache.rs` has 32 slots and a 30-minute reuse limit. Its key does not
track changes to Lore's registry. A fresh embedded process starts without those entries. A new
thread in an existing process need not. Even with eager startup, an optional server can supply
cached tools while connecting (`codex-mcp/src/connection_manager/tool_catalog.rs`).

**Interactive use.** `tui/src/daemon_startup.rs` excludes the implicit shared daemon for
`--no-daemon` or an MCP configuration override. That only applies to server selection.
`tui/src/app/working_directory.rs` can start or fork a thread in another directory.
`tui/src/app/config_persistence.rs` rebuilds configuration with the new directory and the original
CLI overrides. A switch from Atlas to an unlinked worktree could therefore keep an explicit
`--workspace` pointing at Atlas. A fresh connection with those arguments would still be wrong.

**When to resume.** `config/read` can report settings for a directory, but `thread/start` loads
configuration again without requiring the versions just inspected. See
`app-server/src/config_manager_service.rs`, `app-server/src/request_processors/thread_processor.rs`
and `app-server-protocol/src/protocol/v2/thread.rs`. MCP status is too late for this check:
`app-server/src/request_processors/mcp_processor.rs` can request discovery, which creates eager
connections in `codex-mcp/src/mcp/mod.rs`.

Revisit a surface when it can verify the effective local launch and registry binding before startup
or cached tool exposure. Require a new check on every workspace transition, or enforce a single
workspace for the entire invocation. An unlinked destination must receive no Lore registration or
metadata. Follow the [verification plan](../../../docs/plans/client-verification.md) before live
use.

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
  repository conflicts with [developer ownership](../../../docs/decisions/0004-ownership.md).
- A plugin can contribute namespaced servers. A plugin directory identifies the plugin, not the
  active checkout. Verify the source of any workspace signal and how the client unloads the server.

Before installation, demonstrate a trusted binding for a single project or decline ambiguous
multi-root sessions. Exercise parent configurations, duplicate names, nested repositories, added
folders, worktree changes, concurrent projects and reconnection. Check the actual handshake and
read-only tools, including after a catalog refresh. Confirm that cached schemas and instructions
from another project never appear. Require a preview, explicit consent, repeatable application and
exact restoration of owned changes after interruption, preserving unrelated registrations. Lore
currently creates no Antigravity registration to restore.

### MVP 5A: Antigravity feasibility

**2026-12-16 · Level 2.** The standalone IDE meets the published requirements for Intel macOS
12.7.6. The App does not. The CLI offers a possible integration through an editor. See the
[host check](#mvp-5b-antigravity-host-check) for package requirements and remaining blockers. This
review used Google's documentation, release metadata and public protocol and editor source. No
installed build or running session was checked.

**Ordinary startup.** Google's _Get started_, _Download_ and _Changelog_ distinguish three surfaces:

- **App 2.41.1** requires macOS 13 or later. A project can include several folders or start a new
  worktree. Trusting every folder enables repository MCP settings. It does not link those folders to
  a Lore project.
- **Standalone IDE 2.10.0** lists macOS 12 or later and an Intel download. The MCP Store and raw
  configuration support personal and workspace entries. The documented interface does not show how
  to check all open folders before starting a server or retire its tools on a folder change.
- **CLI** has an Intel download. Google's release index listed `1.5.30`, while the installer's
  `darwin_amd64` manifest offered `1.5.31`. Neither establishes Monterey compatibility. `--add-dir`
  and `/add-dir` expand the workspace. `/resume` restores the conversation's project and `/fork` can
  target another project. A fixed launch argument can outlive the intended checkout.

Google's _Customization discovery_ and _Settings_ describe parent discovery up to the repository
root in the App and CLI. CLI `--settings` overrides `settings.json`, not `mcp_config.json`. A
running CLI server can keep a conflicting name. `/mcp` can reload settings and restart servers.
Neither a headless `init` tool list nor a configured `cwd` proves which server is connected. Plugin
variables `PLUGIN_ROOT` and `PLUGIN_DATA` identify plugin storage.

The _Hooks_ reference lists `workspacePaths` on `SessionStart`. It runs before the first model
invocation, with no documented guarantee that it precedes MCP discovery. Its output can inject
conversation steps, not register a session server. User and workspace hook failures can also let
execution continue. A `PreToolUse` check would be too late to protect initialization metadata.

**Candidate: CLI through the Agent Client Protocol (ACP).** Google's _Agent Client Protocol_ guide
describes `agy acp --process-per-session`, which gives each session a worker. ACP v1 `session/new`
can carry an absolute `cwd`, optional `additionalDirectories` and a list of `mcpServers` together
(`agentclientprotocol/agent-client-protocol`, `2624ef67b53d`, `schema/v1/schema.json`). This is an
editor launching the CLI, separate from the standalone IDE and interactive terminal.

A single transmitted path need not mean a single open folder. In `zed-industries/zed` at
`329ef4875474`, `crates/agent_servers/src/acp/v1.rs` sends only the first working directory when the
agent lacks the additional directories capability. An editor with Atlas and an unlinked checkout
could then send the same `cwd` as Atlas alone. A relay reading only that request cannot tell which
folders are open.

**Decision.** Consider only a trusted local launcher that knows the complete folder set before
constructing a fresh session. For exactly one verified checkout, it could use the
[resolver](../architecture/configuration.md#resolution-contract) and supply one read-only stdio
entry with the same `--workspace`. Omit Lore for unlinked or ambiguous locations, including nested
checkouts without their own link. Exclude added folders, resume and fork until a fresh binding can
be enforced. Lore must still verify the binding at startup.

Before proposing an adapter, identify a compatible build and a host that can enforce those limits.
CLI `1.5.26` release notes describe lazy tool loading and collision handling for client-supplied
servers. Neither a separate worker nor a unique name rules out other registrations, shared state or
cached metadata. Require evidence of the effective local launch, independent sessions, reconnection
and cleanup under the [verification plan](../../../docs/plans/client-verification.md).

### MVP 5B: Antigravity host check

**2026-12-16 · Pause at level 2.** Intel macOS 12 has a CLI package candidate. None of the reviewed
editor integrations establishes one fixed checkout and one verified Lore launch per session. This
review used public metadata and source only. No binaries were downloaded or run.

**Build selection.** Homebrew's `antigravity-cli` cask at `e4ed05910aa2` declares Monterey as the
minimum and selects the same Intel `1.5.31-6688508300099584` archive as Google's updater manifest.
The ACP Registry entry at `3947e4d039bd` instead selects `1.5.29` with `acp --process-per-session`.
Its Intel archive URL and published SHA-256 match the older Homebrew cask at `a196b3d7652c`.
Google's `1.5.30` release notes report a fix for ACP ignoring saved permission rules. Do not treat
the two launch paths as equivalent. Package metadata cannot verify execution on macOS 12.7.6.

**Zed 1.32.0** lists Intel and Monterey in `docs/src/macos.md`. At `zed-industries/zed` revision
`53049128656d`, the following paths are relative to `crates/`:

- **Selection.** `project/src/project.rs` builds default directories from visible worktrees. A lone
  file contributes its parent and an empty window can fall back to the home directory. In
  `agent_servers/src/acp/v1.rs`, sending additional directories depends on the agent's capabilities.
  A single `cwd` cannot establish that the developer opened exactly one checkout.
- **Competing launches.** `project/src/context_server_store.rs` merges settings across visible
  worktrees, keeping the first entry per server ID. `agent_servers/src/acp.rs` and its v1 adapter
  forward available enabled configurations independently of the directories sent. For example, a
  server from a second folder can accompany just the first folder's path. Even an empty forwarded
  list says nothing about Antigravity's own
  [configuration sources](antigravity.md#scope-and-connection).
- **Extension scope.** `project/src/context_server_store/extension.rs` gives the MCP command
  provider a snapshot of visible worktree IDs. It does not identify the target ACP session or let
  the provider approve its final server list.
- **Folder changes.** `agent_ui/src/agent_panel.rs` updates active and retained conversations when
  worktrees change. `acp_thread/src/acp_thread.rs` updates local session information. This path does
  not require closing the old ACP session first. Restarting Zed's own MCP server cannot establish
  that the agent retired its copy.
- **Reconnect and shutdown.** `agent_ui/src/conversation_view.rs` can load a saved session during
  recovery. The ACP v1 adapter collects current MCP settings again on load and resume. On release it
  requests `session/close` only if supported. Neither step verifies closure of an MCP child or
  removal of earlier instructions and tools from concurrent sessions.

**Other advertised hosts.** Google requires IntelliJ-based IDEs `2026.2.1` or later. IntelliJ IDEA's
`2026.2` installation guide lists macOS 15 and 26. Android Studio Rabbit 2 introduced ACP, but
Android's _Add an MCP server_ guide excludes stdio from the IDE's own MCP integration. The ACP guide
does not establish a separate way to supply a verified per-session Lore command.

**Resume only with new host evidence.** Require a trusted launcher that can reject missing, extra or
changing folders before exposure, control the effective MCP registrations and start a fresh binding
on reconnect. Then verify the exact build, concurrent isolation and cleanup under the
[client verification plan](../../../docs/plans/client-verification.md). Another synthetic ACP
request cannot establish those host guarantees.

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
