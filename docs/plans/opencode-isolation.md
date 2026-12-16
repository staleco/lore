# OpenCode isolation on Intel macOS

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

The trial covers one trusted Node process. The profile limits names; the probe limits bytes. A live
client can create directories, rotate logs and replace files. Require a separate inventory and
ownership evidence for those operations before allowing them.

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

The [MCP entrypoint](../../src/mcp/server.ts) has a different import graph, reads
[package metadata](../../src/version.ts) and needs document discovery. A separate follow-up must
exercise the actual `--workspace` and `--read-only` command without injecting the staged probe's
`--preserve-symlinks-main` flag. Reuse the
[session checks](../../tests/verification/opencode/evidence.ts) with independently constructed
commands. Neither Node result establishes client-launched access.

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

The [early host loss trial](../guides/verify-opencode.md#test-early-host-loss) replaces the worker's
self-report with three bounded process queries. The trusted host starts one detached worker and
never replaces it. The [supervisor](../../tests/verification/opencode/serviceSession.ts) must
observe that worker independently before stopping the host, then confirm its group disappeared.

These observations are snapshots. A crash between spawn and observation can orphan a worker before
the supervisor learns its identity. OpenCode can also start multiple children and replace them.
Require evidence that covers that gap before relying on automatic recovery. Preserving the private
tree on uncertainty is safe failure, not a pass.

The live design also needs a bounded inventory of client-created state and a reviewed policy for the
actual executable, SDK, checkout imports and registry ancestor metadata. An executable rule alone
cannot restrict arguments. Test macOS service isolation under that policy as well. Do not broaden
access on failure.

Follow the [verification plan](client-verification.md#disposable-harness-requirements). Review
native results before building a live driver. Require separate authorization for that exercise and
record only sanitized outcomes. Installation and shared-service support have separate gates.
