# Verify the OpenCode V2 adapter

The disposable harness exercises the preview adapter without starting OpenCode. For a read-only
preview against your own settings, use the [adapter guide](opencode-adapter.md).

## Run the synthetic check

From a trusted Lore checkout with the [pinned tools](../../CONTRIBUTING.md#local-setup), use a local
temporary directory outside a Git checkout. This command consents to publication and restoration
inside a newly generated home only:

```sh
node tests/verification/opencode/run.ts --synthetic --publish-and-restore
```

The harness creates private home, XDG and temporary directories, a registry and two projects. It
previews the loader, publishes it and verifies a second installation changes nothing. A simulated
SDK checks launches for Atlas and Meridian and rejects an unlinked directory, a nested checkout and
a mapping with a missing policy. Both read-only servers must return the expected project data,
advertise five tools and reject both mutations. The harness checks closure, restores the adapter and
compares the original files before removing the tree.

Expect one JSON result with fixed step outcomes and `live: "blocked"`. Exit `0` means every
synthetic step passed. Exit `2` refuses missing consent, other arguments or inherited OpenCode
service, database or configuration overrides. Exit `1` means the exercise or recovery failed. Check
the failed step; a later successful cleanup cannot turn a failure into a pass.

The supervisor permits three Node children, each with a five-second first reply deadline, a
ten-second lifetime and a 128 KiB output budget. Any stderr fails the run. The overall deadline is
20 seconds, with up to two seconds to confirm termination after a forced stop. `SIGINT` and
`SIGTERM` request cancellation. Synchronous filesystem operations can delay timer delivery.

If closure, restoration or cleanup fails, inspect the private `lore-verification-` directory for
that run under the system temporary directory. Confirm ownership and process closure before
following [conflict recovery](opencode-adapter.md#recover-a-conflict). Never delete by prefix.
Paths, child output and configuration are excluded from the report.

## Check the native boundary

**MVP 3A · Separate authorization required.** The
[preflight](../../tests/verification/opencode/native.ts) tests a candidate macOS sandbox with a
small Node program. It cannot launch OpenCode or publish an adapter. The
[automated tests](../../tests/verification/opencode/native.test.ts) simulate the launcher and
listener. They provide no evidence that macOS enforces this policy.

Review the profile and [probe](../../tests/verification/opencode/sandbox.ts) first. Use the pinned
Node from a trusted checkout on an Intel Mac as a regular user. Use a private temporary location
outside a checkout. Start from a clean terminal without OpenCode, Node or dynamic loader overrides.
Authorize this exact command, its temporary files, loopback listener, process attempts and cleanup
before running it:

```sh
node tests/verification/opencode/native.ts --native-preflight
```

The parent creates a disposable home, XDG directories and an `opencode.json` **above** that home. It
listens on an OS-assigned `127.0.0.1` port for this run only. It invokes the system `sandbox-exec`
with a deny-by-default profile and a staged Node probe. The probe must:

1. Read a known value and open the control file for writing inside the home.
2. Get explicit permission denials when opening the synthetic ancestor settings for reading and
   writing. Neither open creates or truncates a file.
3. Get a permission denial when connecting to the parent's listener. A refused connection to a
   closed port does not count. Any accepted connection fails the run.
4. Get a permission denial when attempting to start one more Node process that immediately exits.
   Its timeout is one second.

Expect one JSON result with `live: "blocked"`. Exit `0` requires `outcome: "pass"` and successful
probe, closure and cleanup. Exit `2` refuses unsupported hosts, an unsafe or missing launcher,
missing consent, extra flags or inherited `OPENCODE`, `OPENCODE_*`, `NODE_OPTIONS`, `NODE_PATH` or
`DYLD_*` variables. Exit `1` means failure. `steps.probe` identifies a failed check (`control`,
`read`, `write`, `service` or `child`), or reports `failed` for an inconclusive launch or reply.
`not run` means no observation. Inspect the failed stage before requesting another run.

The deadline is ten seconds. The probe may return at most 16 bytes on stdout and nothing on stderr.
Cancellation (`SIGINT` or `SIGTERM`), timeout or excess output stops the probe. Allow up to two
seconds each for forced child closure and listener shutdown. Synchronous filesystem work can delay
timers. If process closure is uncertain or files changed, follow the private recovery procedure
above. The parent removes only its own verified fixtures.

Apple has deprecated `sandbox-exec`. Even a pass applies only to these operations by this Node
probe. It does not establish OpenCode's SDK loading, access to Unix sockets or macOS services,
isolation of allowed descendants, or compatibility with an existing background service.

## Plan a live run

**Separate authorization required.** There is no live switch. The synthetic children run trusted
code with Node writes and subprocess creation disabled. They can read files for registry ancestor
checks. This does not isolate a real client's filesystem discovery, network or service access.
Before adding a live driver, review the [native evidence](#check-the-native-boundary), exact client
and SDK builds, and a policy that permits the required MCP children while confining them to the
disposable state and trusted code. Verify service isolation and bounded shutdown of the entire
process tree. If these cannot be established on the existing account, keep the live run blocked.

Use the [verification record](../plans/client-verification.md#verification-record) for one exact
OpenCode V2 build and platform. Record the negotiated protocol and actual SDK version. Mark
unobservable requirements `blocked`. At any unexpected access, disclosure, uncontrolled process or
deadline, stop the scenarios and go to [recovery](#restore-and-check-closure).

## Establish the baseline

1. Confirm the
   [harness requirements](../plans/client-verification.md#disposable-harness-requirements) and
   authorization, including cleanup. Use a fresh private home with separate configuration, data,
   cache, state, runtime and temporary directories. Isolate `HOME`, all corresponding XDG locations
   and the client database. Exclude inherited service endpoints, credentials, configuration
   overrides and unrelated plugins. Check ancestor configuration discovery before launch.
2. Use the [synthetic workspace](../../tests/verification/opencode/fixtures.ts) layout. Link Atlas
   (writable registration) and Meridian (read-only) to different local checkouts. Give both a
   `common.md` with distinct sentinel text. Seed one visible decision under `decisions/` for Atlas
   and `records/` for Meridian. Include a normal subdirectory, an unlinked nested checkout and an
   unrelated directory. Use [different policies](../../tests/helpers/syntheticPolicy.ts).
3. Prepare a harmless unrelated registration and a known client configuration. Keep a private
   baseline of settings bytes, plugin directory entries, registry, policies, project files and
   active registrations. Confirm the loader and receipt are absent. Verify the two linked targets
   independently with [workspace diagnostics](workspace-selection.md#verify-a-link).
4. Establish a private OpenCode server for the exercise. The CLI's `--standalone` mode requests a
   private server; it does not isolate storage. Confirm the server belongs to this run and that
   observations target it. Do not use automatic shared-service discovery. Confirm the baseline
   registration works and no Lore tools or instructions are present.

## Verify discovery and connection

1. In a separate negative fixture, an existing global `lore` registration, even if disabled, must
   block [preflight](../../src/clients/opencode/preflight.ts) without changing any file. Use the
   clean baseline for the successful case.
2. Preview publication. Confirm no changes. Use the harness to publish `opencode/plugins/lore.ts`
   and its private receipt `lore/opencode-plugin.json` under the disposable configuration base.
   Repeat publication and verify the same file identities and bytes, with no duplicate server.
3. Observe actual global plugin discovery, host resolution of `@opencode/plugin`, import of the
   trusted checkout and registration of `ctx.mcp.transform`. Verify discovery both on reload and on
   a fresh private server start. A [synthetic host](../../tests/helpers/adapterHost.ts) cannot
   supply this evidence.
4. Open the Atlas subdirectory. Check `/mcps` there. Confirm the actual launch uses that local
   `ctx.location.directory`, pinned Node and server paths, the disposable `XDG_CONFIG_HOME`,
   `--read-only`, `pool: false` and `protocol: "legacy"`. Observe a classic `initialize` exchange
   and acceptance of a
   [supported revision](../reference/mcp-compatibility.md#session-and-transport). A
   [snapshot by name](../reference/opencode.md#connection-evidence) alone is insufficient.

## Exercise routing and access

Keep both linked locations open **on the same private server**. Two independent servers cannot
demonstrate isolation within one host. If the selected client surface cannot open both locations on
that server, record the gap. Do not switch to a workstation service.

- **Concurrent reads:** verify distinct MCP processes. Interleave `read_doc` calls for `common.md`.
  Each location must return only its own sentinel.
- **Project metadata:** compare `describe_docs`, instructions, category counts and decision previews
  with the expected policy. Neither location may see the other's metadata.
- **Read-only access:** check the [five read tools](../reference/mcp-compatibility.md#tool-behavior)
  in the underlying MCP catalog, even for Atlas. Check how OpenCode groups or filters them. Neither
  mutation may be exposed. Confirm direct mutation denial on disposable data and unchanged bytes.
- **Denied locations:** on fresh setup, the unrelated directory, unlinked nested checkout, ambiguous
  mapping and stale policy must get no Lore registration or metadata. A location with `workspaceID`
  is ineligible.
- **Name collision:** a synthetic location-level `lore` entry, including a disabled one, must
  survive transform replay. Verify its identity; a matching name does not prove Lore supplied it.
- **Location change:** move between linked and unlinked locations. Check tools, instructions and
  sentinel reads again. No cached catalog or session may carry authority into another location.
- **Reconnection:** disconnect and reconnect one location, then reload the plugin. Check both
  locations for correct bindings, no duplicate processes and no cross-project results.

Use separate fixtures for conflicting settings, stale policies and registry changes. After changing
a synthetic link, verify that an existing process keeps its original authority until closed. End it
and require a new process to resolve the current link. See the
[session boundary](../architecture/security-and-isolation.md#checks-by-operation).

## Restore and check closure

1. On a normal run, keep the private server open. Preview restoration, then have the harness restore
   the unchanged owned pair. Verify that the transform unloads and the owned MCP processes exit.
   Check `/mcps` in both locations and confirm unrelated registrations still work. Forced server
   shutdown cannot count as successful plugin unload.
2. Confirm the loader and receipt are absent. A plugin directory created by Lore should disappear
   only if empty. Repeat restoration and expect a no-op. Compare settings, registry, policies,
   documents and unrelated plugins with the baseline, preserving any deliberate unrelated changes.
   Restart only the disposable host and verify Lore stays absent.
3. In a separate disposable trial, interrupt the exercise and check recovery. A replaced loader,
   incomplete pair or uncertain lock must stop automatic restoration. Follow
   [conflict recovery](opencode-adapter.md#recover-a-conflict); never reconstruct ownership or
   overwrite newer files. Record any unresolved state as a failure.
4. On every exit, stop only processes owned by the run within the shutdown deadline. If normal
   restoration would be unsafe, contain the private host first and preserve conflicting state.
   Remove only confirmed disposable artifacts after checking recovery. Submit sanitized outcomes
   against the [verification gate](../reference/client-compatibility.md#opencode-verification-gate).
