# OpenCode isolation on Intel macOS

**MVP 3B.3j · 2026-12-16 · Paused at level 4.** Move to the
[Codex CLI review](../reference/client-compatibility.md#mvp-4a-codex-cli-feasibility). The
[two-server trial](../reference/client-compatibility.md#mvp-3b3h-sandboxed-mcp-sessions) tested
servers launched directly by the supervisor. Repeating it cannot show what happens when OpenCode
owns both launches.

Reopen the design when a client or macOS change, or new evidence on the existing account, addresses
a [readiness gap](#live-readiness-review). Before resuming native trials, identify a way to track
every child from spawn through exit, enforce separate permissions and observe negotiation and both
mutation denials on the client-launched connection. Then test the combined restrictions before
requesting a live exercise.

**MVP 3B.1 decision: test a directly supervised private server first.** The
[2.5.1 candidate](../reference/client-compatibility.md#mvp-3b-live-verification) is eligible for
design review only. The [Node preflight](../reference/client-compatibility.md#mvp-3a-node-preflight)
proved outbound connection and subprocess denials. A separate
[private Node service](../reference/client-compatibility.md#mvp-3b3-private-node-service) passed
with a loopback listener and a detached worker. The live client needs additional permissions.

## What the client can establish

In OpenCode tag `v2.5.1`, `packages/cli/src/services/standalone.ts` starts another copy of the CLI
as a private server. `packages/cli/src/server-process.ts` shows that its stdio mode announces an
HTTP URL and waits for stdin to close. Stdio controls lifetime; the API still uses TCP. Supervising
that server directly would avoid the TUI process and shared service discovery. A parent outside the
sandbox could make requests while the server and its children have no outbound connection grant.
This would qualify only the private server surface.

Require the [reviewed executable digest](../../tests/verification/opencode/serverIdentity.ts), a
fresh per-run credential, an exact loopback endpoint and independent evidence of the listener's
owner before sending credentials. Check the reported server version and identity. Decline redirects,
proxy settings, inherited endpoints and fallback ports. Never send an API request to the workstation
service.

The location, plugin and MCP list routes can establish which directory and registration the server
reports. For the [live scenarios](../guides/verify-opencode.md#exercise-routing-and-access), the
`v2.5.1` source suggests a possible read check:

- `packages/protocol/src/groups/mcp.ts` defines an experimental MCP App call for a location and
  session. `packages/server/src/handlers/mcp.ts` passes the requested tool to `McpTool.appCall`.
  With `mcp_apps` enabled, `packages/core/src/tool/mcp.ts` defaults tool visibility to both model
  and app, checks session permissions and calls the MCP server. Whether this works for interleaved
  `read_doc` calls on the private server remains unverified.
- The same route rejects absent tools before forwarding a call. Lore omits `write_doc` and
  `edit_doc` from its [read-only catalog](../reference/mcp-compatibility.md#tool-behavior). A route
  refusal cannot demonstrate direct denial by a client-launched Lore process. The
  [synthetic calls](../../tests/verification/opencode/evidence.ts) use independent processes.

Require evidence from the actual client for SDK loading, negotiation, routing, denial and unload.
Mark unobservable scenarios blocked.

## Verify the private connection

**MVP 3B.3c · Node experiment.** A matching readiness URL does not prove which process accepted a
connection. A listener can change between inspection and connection. A later `GET /api/info` reply
cannot protect a credential already sent.

The [listener observer](../../tests/verification/opencode/listenerObserver.ts) checks the supervised
host's IPv4 TCP listener before connecting. It then holds the connection open without sending data.
A second snapshot must show the same listening descriptor and one distinct established descriptor
under the same host and user. Its local and remote addresses and ports must match the supervisor's
socket in reverse. Send the disposable challenge only on that socket.

These are snapshots of one trusted host. They do not rule out descriptor sharing, reuse or other
listeners. A future client driver must verify each new connection before authentication and prevent
automatic retries, redirects and substitution of a pooled connection. The
[native trial](../guides/verify-opencode.md#verify-listener-ownership) must pass before relying on
this approach.

## Isolate private storage

**MVP 3B.3d · Node experiment.** OpenCode `v2.5.1` derives its application directories from XDG and
temporary roots in `packages/util/src/global-roots.ts`. `packages/util/src/global.ts` places logs
under data. The CLI selects a database name in `packages/cli/src/database-path.ts`, and
`packages/core/src/database/database.ts` enables write-ahead logging.

The [storage trial](../guides/verify-opencode.md#verify-private-storage) models these locations with
seven fixed names and 43 bytes of synthetic content. The supervisor creates all directories, at most
three levels below the disposable home. The
[probe](../../tests/verification/opencode/storageProbe.ts) creates files exclusively and returns a
SHA-256 digest of their ordered descriptor metadata. This lets the supervisor detect a replacement
even when its name and bytes match.

After closure the [inventory](../../tests/verification/opencode/storageInventory.ts) checks the
original tree, receipt, ownership, mode, link count and exact bytes. It stops at the first unknown
entry without descending into it. It rechecks the whole set before removing anything and each parent
and file version immediately before unlinking. These path checks assume a private tree without a
concurrent writer; checking and unlinking are separate operations.

The trial covers one trusted Node process. The profile limits names; the probe limits bytes.
OpenCode's [storage operations](#minimize-private-storage) need separate evidence.

## Check adapter and registry access

**MVP 3B.3e · Node experiment.** The
[checkout trial](../guides/verify-opencode.md#verify-checkout-access) tests whether the real Lore
adapter can select a linked workspace without reading ancestor settings or document contents. Native
execution requires separate authorization.

### What needs access

The [generated loader](../../src/clients/opencode/artifact.ts) imports `@opencode/plugin` by name
and Lore's [adapter](../../src/clients/opencode/plugin.ts) by file URL. In OpenCode `v2.5.1`,
`packages/cli/script/build.ts` bundles plugin runtime modules and `packages/plugin/src/runtime.ts`
registers them with Bun. Start with no access to workstation `node_modules`, package caches or the
network. Only the real host can demonstrate discovery of `plugins/lore.ts` and resolution of its
SDK. The [synthetic host](../../tests/helpers/adapterHost.ts) substitutes `Plugin.define`.

The [checkout profile](../../tests/verification/opencode/checkoutProfile.ts) derives its paths from
the trusted checkout and [disposable fixtures](../../tests/verification/opencode/fixtures.ts):

- **Code.** Allow reads of the staged probe, the in-memory
  [location helper](../../tests/helpers/openCodeContext.ts), Lore's package manifest and the 21
  TypeScript files in the adapter's runtime graph. Pass canonical files as literal sandbox
  parameters. Never grant the checkout subtree. OpenCode's `packages/plugin/src/source.bun.ts` also
  scans local imports for changes. Watching those files remains a live-host question.
- **Registry.** Allow data reads of the generated `projects.json`. The
  [directory check](../../src/registry/location.ts) inspects every component below the filesystem
  root through the registry directory and checks each component's `.git` child. Grant metadata only
  on those exact paths, including absent markers. A permission error cannot stand in for a missing
  marker. Never grant settings reads or directory listings for this check.
- **Workspace.** Allow metadata for canonical paths, the
  [checkout markers](../../src/projects/workspace.ts) up to the outermost candidate link and the
  document roots. Allow reads of the two synthetic policies. The
  [binding check](../../src/projects/verifyBinding.ts) verifies the root without discovering
  documents. Keep Markdown unreadable in this process.

### Evidence and limits

The [launcher](../../tests/verification/opencode/nativeLaunch.ts) limits the sandbox to 128 path
parameters and 32 KiB of arguments. Each reviewed checkout file must be a nonempty, user-owned
regular file of at most 64 KiB, with one link, no set-ID bits and no group or other write access.
The supervisor compares file identity and version before launch and after a successful reply and
closure. These snapshots assume a trusted checkout without concurrent edits.

The [probe](../../tests/verification/opencode/checkoutProbe.ts) imports `openCodePlugin` directly.
Both linked controls must produce the exact [read-only launch](../../src/clients/opencode/launch.ts)
and dispose of it. Silence alone cannot prove correct selection. The probe also checks the nested
marker and missing policy independently so that a metadata denial fails the trial.

### Isolate the working directory

**MVP 3B.3g · Node experiment.** The
[diagnostic rerun](../reference/client-compatibility.md#mvp-3b3f-checkout-diagnostics) failed in
`process.cwd()`. The original trial starts in the disposable home, which permits metadata checks but
no directory listing. In Apple's `Libc-1507.100.9`, `gen/FreeBSD/getcwd.c` opens `.` read-only
before requesting its path with `F_GETPATH`. Its fallback can open parent directories. This suggests
why metadata alone may be insufficient. The diagnostic does not identify the denied system call.

The [separate trial](../guides/verify-opencode.md#test-an-empty-working-directory) starts the probe
in a new empty `home/cwd` directory. Add only a literal data and metadata read grant for that
directory. It may expose entry names, so the
[private tree](../../tests/verification/opencode/environment.ts) must verify the directory's
identity and emptiness before launch and again before cleanup. Never grant a subtree or allow
listing the home or its ancestors to resolve the working directory.

The probe requires `process.cwd()` to match the expected path. The
[successful trial](../reference/client-compatibility.md#mvp-3b3g-empty-working-directory) shows that
this combination works for the staged Node probe. It does not establish that the original directory
or any real client workspace can be read safely.

## Isolate two MCP sessions

**MVP 3B.3h · Node experiment.** The [MCP entrypoint](../../src/mcp/server.ts) reads
[package metadata](../../src/version.ts) and discovers documents during initialization. The
[supervisor](../../tests/verification/opencode/mcpTrial.ts) constructs both commands from trusted
paths before starting either server. Use `--workspace` and `--read-only` exactly as proposed by the
adapter. Never execute an adapter reply, stage a replacement main or add `--preserve-symlinks-main`.

Both processes start in the same empty `home/cwd` and read the same synthetic registry. The registry
reveals both mappings. Each [profile](../../tests/verification/opencode/checkoutProfile.ts) grants
access to the package manifest and 42 reviewed TypeScript files under the same
[source limits](#evidence-and-limits) as the adapter trial. The server imports mutation code even in
read-only mode. No profile grants writes to documents, policies, registry or source files.

Grant each process only its own workspace metadata, checkout markers and policy, plus literal reads
of its document root, ADR directory and two Markdown files. Directory reads allow enumeration of
names without granting a subtree. Verify the private inventory before launch and after both exits.

The [session checks](../../tests/verification/opencode/evidence.ts) require both servers to finish
discovery before either reads `common.md`. Require distinct category choices and content, then send
both mutation calls directly to each server. A filesystem error cannot substitute for Lore's
read-only denial. The
[passing trial](../reference/client-compatibility.md#mvp-3b3h-sandboxed-mcp-sessions) covers direct
children only.

## Live readiness review

**MVP 3B.3i · 2026-12-16 · Blocked.** This review compares the native results with OpenCode `v2.5.1`
(`d98c6c183c72d0f9aa66108721b2a27c04936df2`). OpenCode paths below are relative to `packages/` at
that revision. Resolve three questions before testing the combined restrictions:

1. Can an independent supervisor account for every child from creation through exit, even if the
   private server dies during spawn? See [process recovery](#account-for-detached-children).
2. Can the host start both servers while keeping their
   [permissions separate](#limit-host-and-child-access)?
3. Can the actual client expose the negotiated protocol and Lore's response to both hidden tools on
   the same client-launched connection? The [MCP App route](#what-the-client-can-establish) filters
   absent tools. An independent process, a changed catalog or a different launch command cannot fill
   that gap.

### Account for detached children

`core/src/mcp/stdio.ts` allows a spawn to finish after close and then stops the late child.
`util/src/cross-spawn-spawner.ts` defaults to detached groups on macOS and records them in a `spawn`
callback. Its exit hook needs a running host. A sudden host death can precede registration or
prevent the hook from running. Closing stdin requests shutdown; it does not prove exit.

The [worker observer](../../tests/verification/opencode/processObserver.ts) needs a live parent and
exactly one stable child across three queries. Faster polling cannot close the gap after
reparenting. Apple's `xnu-8020.140.41` source also rules out assuming that `kqueue` follows forks:
`bsd/sys/event.h` says `NOTE_FORK` omits the child PID, and `bsd/kern/kern_event.c` rejects
`NOTE_TRACK` with `ENOTSUP`. This is source evidence, not a test of the installed kernel.

Require a mechanism active before the first possible spawn that survives host loss and identifies
only this run's descendants. Demonstrate loss during spawn, two simultaneous groups and replacement
during reconnect. Include an unrelated control process. Require bounded counts, independent exit
evidence for every group and one shutdown deadline. A reused PID, a missing observation or an
expired deadline fails the trial. Never signal by name, account or an unverified PID. Keep all
uncertain fixtures. This gap is separate from the
[deferred shutdown failure](../reference/client-compatibility.md#deferred-investigation-unconfirmed-shutdown).

### Minimize private storage

- **Database.** `cli/src/database-path.ts` preserves `:memory:` and `core/src/database/database.ts`
  handles it separately. For a first disposable trial, evaluate a supervisor-set
  `OPENCODE_DB=:memory:` in a fresh child environment. Reject inherited overrides. Verify no
  database, journal or shared-memory file appears. This would cover only an ephemeral database. The
  normal file path requests WAL and tightens permissions on the database and existing `-wal` and
  `-shm` files. Persistent storage, locking and restart behavior need separate evidence.
- **Directories.** `util/src/global.ts` requests recursive creation of data, configuration, state,
  log, cache `bin`, data `repos` and temporary directories. It resolves the temporary directory's
  real path. Pre-create and verify these under the disposable roots. Test whether startup can reuse
  them without a general creation grant. Keep configuration and plugin publication under supervisor
  control. A writable cache must not become an executable search path.
- **Logs.** For the `latest` channel, `util/src/observability/logging.ts` appends to `opencode.log`
  and attempts to create a sibling `opencode.log.trim` lock directory even on the first trim check.
  It compacts the log in place rather than rotating it. Its 50 MiB trim threshold is not a quota.
  Have the supervisor create the log and enforce a byte limit. Allow only the exact lock name. Keep
  log contents out of reports.

The [seven-file verifier](../../tests/verification/opencode/storageInventory.ts) depends on a
cooperating writer's receipt. OpenCode supplies no such receipt. Before allowing new entries, bound
their names, count, depth and total bytes, and establish ownership independently. Test replacement,
links, overflow and interrupted cleanup. Recheck the inventory after all writers close. An expected
name alone never authorizes removal.

### Limit host and child access

- **Server.** `cli/src/commands/handlers/serve.ts` selects stdio mode independently of service mode.
  Review a direct launch of the
  [pinned executable](../../tests/verification/opencode/serverIdentity.ts) with one explicit IPv4
  loopback address and port. `server/src/process.ts` binds an explicit port directly. Refuse
  fallback and verify the [accepted connection](#verify-the-private-connection) before
  authentication. Keep the observers outside the sandbox. Deny outbound connections, unrelated Unix
  sockets and macOS service access. Verify denials against reachable controls.
- **Host reads.** Start with the exact runtime files, disposable configuration, generated loader,
  [adapter imports and metadata](#what-needs-access) and verified private state. Require bundled SDK
  resolution without workstation packages or downloads. Review any additional Bun mapping, watcher
  or service requirement individually. Never grant the checkout or home subtree.
- **MCP launch.** [Lore's launch](../../src/clients/opencode/launch.ts) omits `cwd`.
  `core/src/mcp/client.ts` and `core/src/mcp/stdio.ts` default it to the location directory and
  extend the host environment. Test both synthetic workspace directories as working directories. A
  directory read could reveal names such as Atlas's nested checkout. Check that no host credential
  reaches Node. Keep `--workspace` as the authority.
- **Inheritance.** A single inherited profile combining both projects, writable host state and fork
  permission would give each child more access than the passing trial. Require evidence that the
  host can launch only the intended Node commands and each child retains its own read grants without
  further forks, listener access or client-state writes. A binary allowlist alone cannot constrain
  arguments. If this cannot be enforced with the reviewed launch, keep the driver blocked.

## Boundaries to test

1. **State.** Reuse the [private tree](../../tests/verification/opencode/environment.ts) and
   [synthetic projects](../../tests/verification/opencode/fixtures.ts). Construct the environment
   from scratch. Separate writable client data from the registry, policies, loader and documents.
   Verify ancestor settings stay inaccessible. Never adopt unexpected files for cleanup.
2. **Service.** Allow a listener on one selected loopback TCP port. Require a private exchange and
   explicit denials against unrelated, listening TCP and Unix socket controls. A missing listener or
   connection refusal proves nothing. Reject any accepted connection on a control.
3. **Children.** Permit the pinned Node binary only in the experiment. Check that a child in a new
   process group inherits confinement. Exercise normal shutdown and abrupt host loss. Bound output,
   total time and recovery. Signal only owned process handles. Require independent evidence that the
   group has gone before removing fixtures. Keep uncertain state for private review.

## Stop before live execution

The [early host loss trial](../guides/verify-opencode.md#test-early-host-loss) confirmed one worker
group disappeared after the [supervisor](../../tests/verification/opencode/serviceSession.ts)
identified the worker and stopped the host. It cannot establish recovery before identification. The
separate Node trials do not establish that the combined live policy is safe. Do not broaden access
on failure.

Follow the [verification plan](client-verification.md#disposable-harness-requirements). Review
native results before building a live driver. Require separate authorization for that exercise and
record only sanitized outcomes. Installation and shared-service support have separate gates.
