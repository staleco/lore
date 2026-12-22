# OpenCode isolation on Intel macOS

## Personal use

**MVP 3J · Verify fresh conversations in fixed workspaces.** One developer can open independent
local conversations in different checkouts. Each must start with the right project or no Lore
access. The
[two-server trial](../../packages/docs-public/reference/client-compatibility.md#mvp-3b3h-sandboxed-mcp-sessions)
demonstrated concurrent, confined reads on Intel macOS 12.7.6. The global plugin still needs live
verification.

Assume a trusted Lore checkout, a reviewed client build and trusted local code. Treat document text
and tool arguments as untrusted. Keep
[filesystem confinement](../../packages/docs-public/architecture/security-and-isolation.md),
read-only enforcement and a fixed binding for every Lore process in the preview.

- **Before the first prompt**, verify that each fresh conversation receives only its own tools and
  instructions. Check unlinked and ambiguous locations too. An automatic retry can retain an
  [old listing](../../packages/docs-public/reference/client-compatibility.md#mvp-3f-cache-identity).
  A correct later read cannot clear a failure at startup.
- **During use**, require independent reads, permission checks and cancellation. A stale call or
  late reply reaching another conversation blocks support. A new binding at the same path requires
  [fresh setup](#what-must-restart).
- **Across projects**, exclude moves, forks and resumes that reuse a conversation. Revoke wrapped
  calls on observed retirement. Document
  [what users should do](../../packages/docs-public/guides/opencode-adapter.md#keep-projects-separate)
  because revoking access cannot erase replies OpenCode already holds.

The [global terminal check](client-verification.md#global-terminal-check) uses the developer's
ordinary shared service and synthetic documents. The
[automated first read](client-verification.md#first-opencode-read) targets an isolated host for
verified support. Defer [local discovery](client-verification.md#standalone-terminal-check) until
after MVP 6.

### Session isolation

**MVP 3H · No-go for the original scope, which included moves.** The
[source review and synthetic checks](../../packages/docs-public/reference/client-compatibility.md#mvp-3h-session-isolation)
establish three different boundaries:

- **Registration.** A new setup has a new server name. A captured Atlas tool that looks up its old
  name cannot select the new Meridian registration, even at the same path. The name does not
  authenticate the connection or change the saved listing keys. The separate
  [startup check](#startup-check) handles retries under the old name.
- **Call.** The preview admits only newly observed local conversations. It can reject a wrapped call
  and withhold its result until the last session check. Unloading, a lost event feed or an observed
  move can interrupt that wait. The host can still be processing a permission prompt or call. A
  result already handed back to OpenCode is outside the wrapper's control.
- **Conversation.** OpenCode can include instructions before dispatch, copy settled history on a
  fork and move an idle or active session without consulting Lore first. A move notification comes
  too late to prevent history transfer. Filtering direct tools does not filter messages, shared
  instruction blocks or every cached inventory. Even an unlinked destination without a plugin can
  inherit messages.

For [post-MVP switching](roadmap.md#live-project-switching), require the host to keep history in its
original binding or enforce an empty destination before any prompt, retire old snapshots and exclude
late replies at delivery. Verify
[location changes](../guides/verify-opencode.md#exercise-routing-and-access) on the actual host. A
different Mac alone cannot establish those guarantees.

### Session-owned MCP

**MVP 3I · Do not build a bridge against the open PR.** The
[source review](../../packages/docs-public/reference/client-compatibility.md#mvp-3i-session-owned-mcp)
found a useful improvement for two conversations in the same directory. Only the owner gets the
attached tools. But if Atlas moves to an unlinked checkout, closing its socket still leaves earlier
Atlas replies in the conversation. The proposed route is also unavailable in the existing 2.5.1
terminal.

If a released host can enforce the [conversation boundary](#session-isolation), prefer a single
client adapter that starts automatically with a fresh terminal session. It would need a trusted
local directory and session identity before the first prompt, plus an authenticated connection to
the intended host. Use the [resolver](../../src/projects/resolveProject.ts) and
[binding assertion](#startup-check) to start one read-only Lore child. Keep Lore on
[stdio](../decisions/0006-mcp.md). The adapter would own the child's pipes and the outbound session
socket, with bounded messages, pending work and shutdown. This requires a separate transport and
compatibility review. Never fall back to a directory attachment or expose the same project through
the global plugin alongside it.

Use a fresh name per attachment. Check the caller and binding before dispatch and again before
returning results. Do not assume the
[plugin guards](../../packages/docs-public/architecture/client-integrations.md#opencode-session-checks)
apply to session tools. On disconnect or uncertain ownership, stop forwarding, discard pending
results and confirm child exit. Require fresh setup and empty history for a new binding.

#### Acceptance cases for a released candidate

Use the [disposable harness requirements](client-verification.md#disposable-harness-requirements)
and separate live authorization. These are proposed tests, not results.

1. **Startup and scope.** Start two conversations in one checkout and another in Meridian. Attach
   only the first to Atlas. Check the untouched sibling's first prompt and catalog. Interleave
   `common.md` reads in Atlas and Meridian. Unlinked, nested unlinked, ambiguous, remote and
   mismatched locations must receive no Lore tools, instructions or results.
2. **Access.** Verify the actual handshake, five read tools and both direct mutation denials on the
   same child. Check effective permissions for direct and Code Mode calls, including denial before
   dispatch. Reject the wrong owner, ticket reuse and competing names without disturbing another
   session.
3. **Replacement.** Delay a read, disconnect and reconnect. Try a captured call against a same-name
   replacement and close the newest of two connections. Neither a replacement nor an older socket
   may serve the stale call. Relink the same path and delay or fail startup with a warm database.
   Inspect the first prompt for stale schemas and instructions.
4. **History and closure.** Exercise idle, queued and round-trip moves, forks, resumes and deletion
   during a read. Require refusal before transfer or a clean destination with no inherited content,
   metadata or late replies. Confirm unrelated sessions still work, both endpoints close, owned
   children exit and [restoration](../guides/verify-opencode.md#restore-and-check-closure) succeeds.

### Fixed workspace bindings

**MVP 3G.1 · Implemented in the plugin preview and MCP server.** After relinking a checkout from
Atlas to Meridian, a running Atlas process stays on Atlas. A new
[direct launch](../../tests/isolation/workspaceIsolation.test.ts) resolves Meridian. An automatic
retry of the **old plugin registration** fails before initialization.

#### Startup check

1. At setup the [adapter](../../src/clients/opencode/workspace.ts) calls
   [the resolver](../../src/projects/resolveProject.ts) once. The
   [assertion](../../src/projects/bindingAssertion.ts) covers the canonical workspace, project ID,
   registered mode, canonical policy path, validated policy, effective mode and the
   [session's](../../src/projects/projectSession.ts) canonical root, device and inode. Unrelated
   links and Markdown edits do not affect it. Setup never scans documents.
2. Each setup generates a random 16-byte salt and a versioned SHA-256 digest. The encoding sorts
   object keys, preserves array order and represents filesystem integers as decimal strings. The
   [launch](../../src/clients/opencode/launch.ts) adds `--expect-binding` to the explicit read-only
   workspace command. Replay and reconnect reuse the value. Keep it out of diagnostics. It detects
   mismatches under a trusted launcher and provides no authentication.
3. On every launch [startup](../../src/mcp/startup.ts) validates the
   [option](../../packages/docs-public/reference/mcp-compatibility.md#session-and-transport),
   resolves `--workspace` independently and checks the exact verified session that will back the
   engine. Failure means a fixed diagnostic, exit `1` and empty stdout. Never retry without the
   assertion. Verify the effective adapter command includes it: a direct launch cannot detect a
   stripped option.

The assertion compares two snapshots. It cannot detect a change away and back to identical values,
revoke a running process or erase data already in OpenCode. A changed command affects the
[saved listing keys](#cache-identity) but cannot prove what the first prompt saw.

#### What must restart

A new conversation can share a location's existing registration. An MCP reconnect can reuse it too.
At the
[reviewed 2.5.1 revision](../../packages/docs-public/reference/client-compatibility.md#mvp-3c-supervised-session),
`packages/server/src/handlers/location.ts` delegates location reload to the service map.
`packages/core/src/location-service-map.ts` describes rebuilding **all** cached instances. That is
not a targeted reset. A service restart can reopen the same database and saved tool listings.

Require evidence that the affected registration unloaded, its child exited, old calls and replies
cannot reach the replacement, and the new setup starts with fresh tools and history. Do not resume,
fork or move the old conversation into the new binding. A full service restart is unnecessary if the
host proves this for one location. Restarting alone is insufficient. No such handoff is verified on
the shared service. Keep unrelated sessions running and stop if isolation is uncertain.

#### Acceptance evidence

- [Process tests](../../tests/isolation/adapterIsolation.test.ts) exercise retries, relinking before
  first spawn, unlinking, policy or mode changes and root replacement at the same path. They also
  check independent projects, fresh setup and successful retries after Markdown edits.
- [Startup tests](../../src/mcp/startup.test.ts) cover malformed and conflicting options.
  [Plugin tests](../../src/clients/opencode/plugin.test.ts) cover replay and
  [launch inspection](../../src/clients/opencode/registration.test.ts) leaves asserted bindings
  unknown. [Direct launch compatibility](../../tests/compatibility/workspace.test.ts) still applies.
- Require separate [client evidence](client-verification.md#first-opencode-read) for saved metadata,
  pending replies and history. The server check does not qualify live installation.

### Cache identity

**MVP 3F · A fresh identifier works for saved listings only.** The
[source review](../../packages/docs-public/reference/client-compatibility.md#mvp-3f-cache-identity)
rules out a cache-only fix for relinking. Consider this sequence: OpenCode loads Atlas, the checkout
is relinked to Meridian, then the connection drops. OpenCode can retry the original launch without
running plugin setup. The [startup check](#startup-check) now rejects that retry, but the
conversation may still have Atlas's instructions.

If the host can first enforce a fresh setup for every change of binding, prefer one random UUID per
verified plugin activation. Generate it once after
[workspace verification](../../src/clients/opencode/workspace.ts) and capture it alongside the
directory. Set it in the [local launch environment](../../src/clients/opencode/launch.ts) alongside
`XDG_CONFIG_HOME`. Keep it stable during transform replay to avoid restarting the server on
unrelated changes. A new setup gets a new value even at the same path. Treat it only as a cache key
input, never as a credential, workspace selector or reason to skip server verification.

This avoids encoding paths, project names or policy contents in the identifier. Keep it out of
diagnostics. The cost is a cold tool list on each setup and more saved entries until OpenCode prunes
them. Do not edit the client's database. A deterministic fingerprint could reuse listings, but would
need to track the project, canonical root and its filesystem identity, effective policy and mode. It
could still miss category changes or a return to an earlier binding. Neither approach detects a
change while the same registration remains active.

**Hold MVP 3F.1.** Fresh setup already changes the command through the random salt. Before adding a
separate identifier, establish whether it adds protection and how the host can retire the old
registration, retained metadata, outstanding calls and conversation before a different binding
becomes visible. Include changes between plugin setup and child startup. A watcher notification
after a change or a child refusing startup is too late to protect the first prompt.

Required acceptance cases for a future change:

- **Adapter tests:** concurrent setups get distinct values, replay stays stable and a fresh setup
  gets a new value. Invalid, ambiguous and unlinked locations add nothing. Preserve name collisions,
  the read-only command and the existing environment. Check the exact launch in the
  [host evidence](../../tests/verification/opencode/evidence.ts) and
  [checkout probe](../../tests/verification/opencode/checkoutProbe.ts).
- **Authorized client checks:** extend the
  [same-path case](client-verification.md#first-opencode-read) to policy changes, root replacement,
  unlinking and relinking back to Atlas. Exercise both fresh setup and automatic reconnect with a
  delayed or failed start. Require no stale schemas or instructions before the first response. An
  old tool must not reach the replacement, and a late reply must not enter the new conversation.
  Verify the other project's session keeps working.

## Embedded SDK

**MVP 3D · Do not build an embedded launcher for OpenCode 2.5.1.** The
[SDK review](../../packages/docs-public/reference/client-compatibility.md#mvp-3d-embedded-sdk) found
no supported way to attach the existing terminal to the in-process host or keep a session's history
in one workspace. Building a new terminal or maintaining an API bridge would defeat the purpose of
embedding.

Embedding OpenCode in the launcher would also put host code in the process that owns the MCP pipes.
Moving the SDK into a separately restricted child would preserve that separation but bring back the
[private channel requirement](#what-can-invalidate-the-design).

Reconsider embedding only if the stock terminal can use a host that enforces a fixed session and
isolates the launcher's MCP connection. Require evidence for the target Mac and sandbox before a
trial. The first useful implementation would connect one native read tool to the supervised
read-only server. In a separately authorized exercise, trace a real terminal request for `common.md`
through that connection and back to the same session. Verify that a move is refused before history
can cross workspaces, then confirm shutdown and cleanup. That first read would be only one part of
the [client verification plan](client-verification.md#supervised-opencode-session).

## Supervised session

**MVP 3C.1 · Synthetic revocation check passed.** The
[guard tests](../../packages/docs-public/reference/client-compatibility.md#mvp-3c1-session-revocation)
show how to cut off a captured tool once the launcher revokes access. The
[source review](../../packages/docs-public/reference/client-compatibility.md#mvp-3c-supervised-session)
found no way for the plugin to prevent a session move. **No-go for a live driver or interactive
use.**

### How a read would work

1. A launcher [resolves and verifies](../../src/projects/resolveProject.ts) the developer's explicit
   workspace. It starts two direct children with separate sandbox profiles. Only the existing Lore
   server gets its [project read grants](#isolate-two-mcp-sessions). It independently binds the same
   workspace read-only. Stop on any change to the selected mapping, policy or root during startup.
2. The launcher keeps the MCP pipes. Before enabling the plugin, verify the handshake, five-tool
   catalog and project-specific controls on that connection. Start a fresh private OpenCode host
   with no other plugins from disk, inherited settings, document access, outbound connections or
   permission to spawn. Keep [listener verification](#verify-the-private-connection) and
   [storage limits](#minimize-private-storage) in force.
3. The launcher alone controls the authenticated API. Create one new top-level session with the
   explicit local directory. Require the same canonical directory in the launcher, plugin location
   and stored session, with no remote workspace ID. Enable the two generic tools only after that
   check. Refuse name collisions. No project-specific metadata belongs in the tool definitions.
4. A native tool sends only a validated search query or relative Markdown path over a dedicated
   channel. The launcher constructs the corresponding `search_docs` or `read_doc` request on the
   already bound connection. Check the active session and channel before forwarding and before
   returning the result. Discard late replies. Never pass through arbitrary JSON-RPC.

### What can invalidate the design

- **Session moves.** For the first exercise, the launcher must issue only fixed operations against
  its own fresh session. Keep the server credential private. Exclude arbitrary API access, imports,
  forks, subagents, background jobs, other session creators and tools that can move a session. Prove
  those restrictions hold inside the host too. A session ID, two matching location snapshots or a
  move notification cannot exclude a move away and back or remove prior results from history. If
  prevention requires an unrestricted TUI to cooperate, stop. A new location needs a new pair.
- **Channel ownership.** Evaluate an extra inherited descriptor for each direction. Node 24.20.0's
  `child_process.spawn` supports extra `stdio` pipes. Bun documents `fd` options for `node:fs`
  streams. Neither establishes that the packaged client preserves those descriptors or supports
  bounded, cancellable I/O through them. Keep stdin for the host lifetime and stdout for readiness.
  The descriptors belong to the process, not a particular plugin. Require a reviewed, exclusive host
  and verify endpoints before exchanging data. Reject descriptor reuse, competing readers,
  unexpected code or a need for broader grants. Never fall back to a shared socket or file.
- **Shutdown.** Revoke access before disposal. On cancellation, reload, host loss, channel failure
  or uncertain identity, reject further calls and pending results. Close both children under one
  deadline, confirm both exits independently and recheck state before cleanup. Preserve uncertain
  fixtures. A reconnect starts from scratch.

### Synthetic revocation check

The [session guard](../../tests/verification/opencode/sessionGuard.ts) binds a linked workspace
read-only and accepts only a `read_doc` request for `common.md`. It checks the caller and both
locations before forwarding and again before returning content. A second request cannot queue behind
a pending read. Cancellation or disposal releases the waiting caller without content and permanently
disables the captured executor. The underlying read may still finish.

**Stop here.** The guard can detect an observed mismatch, but a move away and back between checks
could go unnoticed. Resume only with evidence that the host can enforce one fixed session and a way
to verify exclusive access to the inherited channel under the combined sandbox. Follow the
[candidate-specific checks](client-verification.md#supervised-opencode-session) for any later trial.

## Global plugin preview

**MVP 3B.3j · 2026-12-16 · Paused at level 4.** The review moved to
[Codex CLI](../../packages/docs-public/reference/client-compatibility.md#mvp-4a-codex-cli-feasibility).
The
[two-server trial](../../packages/docs-public/reference/client-compatibility.md#mvp-3b3h-sandboxed-mcp-sessions)
tested servers launched directly by the supervisor. Repeating it cannot show what happens when
OpenCode owns both launches.

**MVP 3K · Stop before building a live driver.** The
[one-launch review](../../packages/docs-public/reference/client-compatibility.md#mvp-3k-first-read-feasibility)
leaves three gaps even with only Atlas and an unlinked control. Reopen the
[first read](client-verification.md#first-opencode-read) when there is a way to:

1. Account for the child from spawn through exit even if the host dies before reporting a PID. A
   [parent identity check](#account-for-detached-children) alone cannot do this.
2. Enforce Atlas-only read grants without passing the host's permissions to write client state,
   listen or fork. Keep the [actual launch](../../src/clients/opencode/launch.ts) under test.
3. Observe the negotiated MCP revision on that connection. A second probe, a changed launch command
   or a connected status cannot establish it.

The first read needs neither a second linked process nor a direct call to a hidden mutation. Keep
those checks for full verification. Conversation moves are outside this trial.

**MVP 3B.1 decision: test a directly supervised private server first.** The
[2.5.1 candidate](../../packages/docs-public/reference/client-compatibility.md#mvp-3b-live-verification)
is eligible for design review only. The
[Node preflight](../../packages/docs-public/reference/client-compatibility.md#mvp-3a-node-preflight)
proved outbound connection and subprocess denials. A separate
[private Node service](../../packages/docs-public/reference/client-compatibility.md#mvp-3b3-private-node-service)
passed with a loopback listener and a detached worker. The live client needs additional permissions.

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

The location, plugin and MCP list routes can corroborate the reported directory and registration.
Use the
[normal tool executor](../../packages/docs-public/reference/client-compatibility.md#mvp-3k-first-read-feasibility)
for the first read. A scripted model response could request tools without an external provider. It
must leave dispatch, permission evaluation and results to OpenCode and Lore.

The earlier MCP App idea cannot verify this path. `McpTool.appCall` asks for permission and calls
MCP directly, outside the [wrapped executor](../../src/clients/opencode/session.ts). It also rejects
absent tools before dispatch. A refusal there cannot demonstrate direct denial of `write_doc` or
`edit_doc` by Lore. The [synthetic calls](../../tests/verification/opencode/evidence.ts) use
independent processes. Mark unobservable scenarios blocked.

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
  [location helper](../../tests/helpers/openCodeContext.ts), Lore's package manifest and the 22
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
[diagnostic rerun](../../packages/docs-public/reference/client-compatibility.md#mvp-3b3f-checkout-diagnostics)
failed in `process.cwd()`. The original trial starts in the disposable home, which permits metadata
checks but no directory listing. In Apple's `Libc-1507.100.9`, `gen/FreeBSD/getcwd.c` opens `.`
read-only before requesting its path with `F_GETPATH`. Its fallback can open parent directories.
This suggests why metadata alone may be insufficient. The diagnostic does not identify the denied
system call.

The [separate trial](../guides/verify-opencode.md#test-an-empty-working-directory) starts the probe
in a new empty `home/cwd` directory. Add only a literal data and metadata read grant for that
directory. It may expose entry names, so the
[private tree](../../tests/verification/opencode/environment.ts) must verify the directory's
identity and emptiness before launch and again before cleanup. Never grant a subtree or allow
listing the home or its ancestors to resolve the working directory.

The probe requires `process.cwd()` to match the expected path. The
[successful trial](../../packages/docs-public/reference/client-compatibility.md#mvp-3b3g-empty-working-directory)
shows that this combination works for the staged Node probe. It does not establish that the original
directory or any real client workspace can be read safely.

## Isolate two MCP sessions

**MVP 3B.3h · Node experiment.** The [MCP entrypoint](../../src/mcp/server.ts) reads
[package metadata](../../src/version.ts) and discovers documents during initialization. The
[supervisor](../../tests/verification/opencode/mcpTrial.ts) constructs both commands from trusted
paths before starting either server. This trial uses `--workspace` and `--read-only` without the
plugin assertion. Never execute an adapter reply, stage a replacement main or add
`--preserve-symlinks-main`.

Both processes start in the same empty `home/cwd` and read the same synthetic registry. The registry
reveals both mappings. Each [profile](../../tests/verification/opencode/checkoutProfile.ts) grants
access to the package manifest and 43 reviewed TypeScript files under the same
[source limits](#evidence-and-limits) as the adapter trial. The server imports mutation code even in
read-only mode. No profile grants writes to documents, policies, registry or source files.

Grant each process only its own workspace metadata, checkout markers and policy, plus literal reads
of its document root, ADR directory and two Markdown files. Directory reads allow enumeration of
names without granting a subtree. Verify the private inventory before launch and after both exits.

The [session checks](../../tests/verification/opencode/evidence.ts) require both servers to finish
discovery before either reads `common.md`. Require distinct category choices and content, then send
both mutation calls directly to each server. A filesystem error cannot substitute for Lore's
read-only denial. The
[passing trial](../../packages/docs-public/reference/client-compatibility.md#mvp-3b3h-sandboxed-mcp-sessions)
covers direct children only.

## Live readiness review

**MVP 3B.3i · 2026-12-16 · Blocked.** This review compares the native results with OpenCode `v2.5.1`
(`d98c6c183c72d0f9aa66108721b2a27c04936df2`). OpenCode paths below are relative to `packages/` at
that revision. The original review identified three gaps:

1. Can an independent supervisor account for every child from creation through exit, even if the
   private server dies during spawn? See [process recovery](#account-for-detached-children).
2. Can the host start both servers while keeping their
   [permissions separate](#limit-host-and-child-access)?
3. Can the actual client expose the negotiated protocol and Lore's response to both hidden tools on
   the same client-launched connection? The [MCP App route](#what-the-client-can-establish) filters
   absent tools. An independent process, a changed catalog or a different launch command cannot fill
   that gap.

For the first read, resolve questions 1 and 2 for one launch and observe negotiation on that
connection. Check the read-only catalog and unchanged fixtures. Reserve direct mutation denial on
the client-launched connection for
[full verification](../guides/verify-opencode.md#exercise-routing-and-access). If the client filters
both calls, record that evidence gap before deciding on installation.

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

**MVP 3K · Skip a native helper.** Recording the host's unique ID before it spawns a child could
help verify a surviving candidate's original parent. But if OpenCode dies before reporting the
child, the supervisor has no candidate. Looking through other processes on the account would expand
inspection beyond the trial and still miss children that already exited. An empty snapshot cannot
authorize cleanup. Keep uncertain fixtures for private review.

Require a mechanism active before the first possible spawn that survives host loss and identifies
only this run's descendants. Demonstrate loss during spawn. Test two groups and replacement before
adding concurrency and reconnects. Include an unrelated control. Require bounded counts, independent
exit evidence for every group and one shutdown deadline. A reused PID, a missing observation or an
expired deadline fails the trial. Never signal by name, account or an unverified PID. Keep all
uncertain fixtures. This gap is separate from the
[deferred shutdown failure](../../packages/docs-public/reference/client-compatibility.md#deferred-investigation-unconfirmed-shutdown).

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
