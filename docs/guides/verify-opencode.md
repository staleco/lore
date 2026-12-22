# Verify the OpenCode V2 adapter

The disposable harness exercises the adapter without starting OpenCode. For experimental global
installation and a conversation in the ordinary terminal, use the
[adapter guide](../../packages/docs-public/guides/opencode-adapter.md).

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
a mapping with a missing policy. The harness checks distinct activation names, tool transform
registration and disposal, and each `--expect-binding` against its fixture, then constructs
independent asserted commands from trusted paths. Both read-only servers must return the expected
project data, advertise five tools and reject both mutations. The harness checks closure, restores
the adapter and compares the original files before removing the tree.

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
following
[conflict recovery](../../packages/docs-public/guides/opencode-adapter.md#recover-a-conflict). Never
delete by prefix. Paths, child output and configuration are excluded from the report.

## Check the native boundary

**MVP 3A · Separate authorization required.** The
[preflight](../../tests/verification/opencode/native.ts) tests a candidate macOS sandbox with a
small Node program. It cannot launch OpenCode or publish an adapter. The
[automated tests](../../tests/verification/opencode/native.test.ts) simulate the launcher and
listener. In the
[seven native runs](../../packages/docs-public/reference/client-compatibility.md#mvp-3a-node-preflight),
only the [combined experiment](#test-entrypoint-resolution) passed. The command below still selects
the original baseline. Each new run requires its own authorization.

Review the [launch profiles](../../tests/verification/opencode/nativeLaunch.ts) and
[probe](../../tests/verification/opencode/sandbox.ts) first. Use the pinned Node from a trusted
checkout on an Intel Mac as a regular user. Use a private temporary location outside a checkout.
Start from a clean terminal without OpenCode, Node or dynamic loader overrides. Authorize this exact
command, its temporary files, loopback listener, process attempts and cleanup before running it:

```sh
node tests/verification/opencode/native.ts --native-preflight
```

The parent creates a disposable home, XDG directories and an `opencode.json` **above** that home. It
listens on an OS-assigned `127.0.0.1` port for this run only. It starts up to six Node processes in
sequence through the system `sandbox-exec`. Each uses the same deny-by-default profile, Node
executable and private environment. The parent checks the fixtures before each launch and waits for
the expected exit code and exact output before continuing.

The first five launches check the Node version, silent JavaScript execution, two ways of writing to
stdout and a small `startup.mts` file with a type annotation. The silent check sets exit code `42`
and must produce no output. This distinguishes it from a process that exits normally without running
the script. Every other check requires exit `0` to pass.

The sixth launch runs the isolation probe. It must:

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
`DYLD_*` variables. Exit `1` means failure. Check `steps.probe`, `steps.closure` and `steps.cleanup`
separately. `not run` means no observation.

### Test the root directory exception

The
[fifth baseline run](../../packages/docs-public/reference/client-compatibility.md#mvp-3a-node-preflight)
reported `runtime-loop` during silent JavaScript startup. On macOS, libuv can open `/` read-only to
reserve a file descriptor for event loop notifications. The baseline profile denies that read.

**Separate authorization required.** The experiment adds one rule to all six launches:
`(allow file-read-data (literal "/"))`. It may expose top-level entry names to the child. The rule
does not grant access to the contents of those entries or add write, network or process permissions.
The probe does not list the directory. Review the same prerequisites and side effects as for the
[baseline](#check-the-native-boundary) before authorizing this exact command:

```sh
node tests/verification/opencode/native.ts --native-preflight --root-read-experiment
```

The JSON includes `profile: "root-read"` for this selection. The baseline command omits the field.
The runner never switches profiles on failure or saves the selection. Share only the JSON result.

- Reaching `descriptor` or later means the silent check passed. That supports the hypothesis but
  does not prove which system call failed on the baseline.
- If `javascript` still reports `runtime-loop`, the extra rule was insufficient. Stop and review the
  failure before changing permissions.
- Any failed isolation check still fails the run. Even a pass applies only to this experimental
  profile and leaves live verification blocked.

### Test entrypoint resolution

The [sixth run](../../packages/docs-public/reference/client-compatibility.md#mvp-3a-node-preflight)
reached `typescript` with the root directory exception and reported `node-permission`. Node normally
resolves the main script's real path. That can require inspecting ancestor directories outside the
disposable home. The earlier result does not identify the denied operation.

**Separate authorization required.** Review the
[root directory exception](#test-the-root-directory-exception) and its exposure of top-level names.
To test the same profile with a different loader option, authorize this exact command:

```sh
node tests/verification/opencode/native.ts --native-preflight --root-read-experiment --preserve-symlinks-main
```

The runner passes `--preserve-symlinks-main` only to Node launches of `startup.mts` and `probe.mts`.
Node uses the supplied main path without its usual real-path lookup. The parent still checks the
private directories, file identities and contents before each launch. If it detects a replacement,
it stops. The flag adds no sandbox permissions and does not change how Node resolves imports.

The seventh run passed with `profile: "root-read"` and `entrypoint: "preserve-symlinks-main"` on
Intel macOS 12.7.6 with Node.js 24.20.0. Reaching `isolation` only confirms startup. Require
`outcome: "pass"` and check the probe, closure and cleanup separately. Share only the JSON result.
This selection remains experimental and `live` stays `"blocked"`.

### Diagnose a failed preflight

Start with `steps.phase`. It identifies the last launch attempted. An earlier check must have passed
before the next can start. `steps.closure` refers to that last launch.

| `steps.phase` | Where to investigate a failure                                                  |
| ------------- | ------------------------------------------------------------------------------- |
| `not run`     | No launch attempted. Check eligibility, listener setup and fixture preparation. |
| `version`     | Check sandbox application, executable loading and Node's `--version` response.  |
| `javascript`  | Check runtime startup and inline execution without writing to stdout.           |
| `descriptor`  | Silent execution worked. Check `node:fs` and `writeSync` on descriptor `1`.     |
| `stdout`      | The direct write worked. Check Node's stdout stream setup and write.            |
| `typescript`  | Both writes worked. Check file access, module loading and type stripping.       |
| `isolation`   | All startup checks passed. Check the full probe's imports and progress markers. |

Only `isolation` emits progress markers. `steps.reached` names the last check the parent saw it
**enter**. It does not mean that check passed. The order is `init`, `control-read`, `control-write`,
`read`, `write`, `service`, `child`. For example:

- `phase: "typescript"` with `probe: "stderr"` means the small `.mts` launch emitted an unfamiliar
  diagnostic. `reached: "none"` is expected because the full probe has not run.
- `phase: "isolation"` with `reached: "none"` means no valid initial marker arrived. A missing
  marker cannot prove that Node never started.
- `stderr` with `reached: "service"` means the probe reached the loopback check. Inspect that
  operation before changing the sandbox profile.

| `steps.probe`                                     | What to check                                                                                  |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `listener`                                        | The parent could not establish or maintain its temporary loopback listener.                    |
| `launch`                                          | Check that the system sandbox executable can start under this account.                         |
| `sandbox-apply`, `sandbox-exec`, `sandbox-stderr` | Review profile application, execution of Node or another launcher diagnostic, respectively.    |
| `sandbox-profile`                                 | Review the sandbox profile syntax and parameters for this macOS version.                       |
| `loader-stderr`, `node-stderr`, `node-permission` | Check dynamic library loading, Node startup or a Node permission error, respectively.          |
| `node-lstat`, `node-stat`, `node-realpath`        | Node reported a permission error inspecting metadata or resolving a path.                      |
| `node-open`                                       | Node reported a permission error opening a file. The diagnostic does not identify the file.    |
| `node-warning`, `runtime-fatal`, `permission`     | Check for a Node warning, a fatal runtime diagnostic or a permission error of unknown origin.  |
| `runtime-thread`, `runtime-loop`, `runtime-v8`    | Check thread creation, event loop initialization or V8 startup, respectively.                  |
| `init`                                            | Check the staged script name, working directory, home and assigned port.                       |
| `control-read`, `control-write`                   | The in-home control failed. Check the allowed read or write operation first.                   |
| `read`, `write`, `service`, `child`               | The probe did not establish the required denial. `service` also covers an accepted connection. |
| `stream`, `stderr`, `overflow`                    | A pipe failed, the child emitted unclassified diagnostics or stdout exceeded its limit.        |
| `exit`, `terminated`                              | The exit code differed from the expected code for this phase or a signal ended the process.    |
| `empty`, `invalid`                                | A required reply was missing or the output differed from the expected reply.                   |
| `timeout`, `cancelled`                            | Check the deadline or interruption, then confirm closure and cleanup.                          |

The runner requests termination on the first stderr byte. It combines up to 512 bytes across
fragments received by shutdown and reports only fixed labels. A truncated or unfamiliar diagnostic
can still yield `stderr`. A forced stop preserves the first observed failure. If `probe` passed but
`cleanup` failed, inspect the disposable tree before retrying.

All six launches share one ten-second deadline. Each has a 16-byte stdout limit and must emit
nothing on stderr. The isolation reply must include all seven one-byte markers in order and a
passing verdict. Cancellation (`SIGINT` or `SIGTERM`), timeout or excess output stops the run. Allow
up to two seconds each for forced child closure and listener shutdown. Synchronous filesystem work
can delay timers. If process closure is uncertain or files changed, follow the private recovery
procedure above. The parent removes only its own verified fixtures.

Apple has deprecated `sandbox-exec`. Even a pass applies only to these operations by this Node
probe. It does not establish OpenCode's SDK loading, access to Unix sockets or macOS services,
isolation of allowed descendants, or compatibility with an existing background service.

## Test a private Node service

**MVP 3B.3 · Separate authorization required.** Review the
[isolation plan](../plans/opencode-isolation.md),
[runner](../../tests/verification/opencode/boundary.ts) and
[staged probe](../../tests/verification/opencode/serviceProbe.ts). Use a clean external terminal on
the reviewed Intel Mac with Node.js 24.20.0 and the
[baseline prerequisites](#check-the-native-boundary). The runner also refuses Node command-line
options, `NODE_*`, `BUN_*` and `*_PROXY` environment overrides. Authorize this exact command and the
temporary effects below before running it:

```sh
node tests/verification/opencode/boundary.ts --native-boundary --private-server-experiment
```

The parent creates a private home, registry, Atlas and Meridian fixtures, ancestor settings and two
control listeners: an OS-assigned IPv4 loopback port and a Unix socket in the private tree. It
starts up to two sandboxed Node hosts in sequence. Each may launch one detached Node worker. Neither
run starts OpenCode or publishes a plugin.

The [experimental profile](../../tests/verification/opencode/nativeLaunch.ts) uses the literal root
read exception, with its possible exposure of top-level names, and `--preserve-symlinks-main` for
the staged script. It adds reads of the two synthetic checkouts, creation and removal of one
writable data file, a loopback listener on one random high port per trial and permission to fork.
The only allowed executable is Node. The trusted probe limits the number of launches; the profile
does not enforce that count. No outbound connection grant is added.

1. Both host and worker must read both synthetic control documents, create and remove the scratch
   file, and receive explicit denials for document and registry write opens, ancestor settings
   access and connections to both control listeners. This tests OS access, not project routing.
2. The supervisor checks the exact announced endpoint and exchanges two disposable 16-byte values
   over a single TCP connection. In the first trial it closes stdin normally. In the second it sends
   `SIGKILL` to the owned host while the worker is running. The worker must exit on loss of its
   input pipe. The supervisor checks the worker group with signal zero and requires it to disappear.
   It never sends a termination signal to a reported process number.
3. Both trials share 20 seconds. Each staged process has an eight-second watchdog. Each host and
   worker pair shares 160 bytes of stdout. Any stderr stops the trial. Allow up to two seconds for
   forced closure, two for group confirmation and two for listener shutdown. Synchronous filesystem
   operations can delay timers. An occupied port fails the trial without retry.

Share only the JSON result. Exit `2` means refusal, `1` failure and `0` success. Require
`outcome: "pass"`, `trial: "loss"`, `phase: "shutdown"` and passing `closure`, `controls` and
`cleanup` in `steps`. `live` remains `"blocked"`. On failure, check the last trial, phase and
optional `issue` label (`projects`, `settings`, `storage`, `tcp`, `unix`, `listen` or a sanitized
stderr category). `SIGINT` and `SIGTERM` request cancellation. Uncertain worker identity, closure or
changed fixtures can leave the private tree for [manual recovery](#run-the-synthetic-check). Check
the [shutdown diagnostics](#interpret-shutdown-failures) before considering another run.

## Test early host loss

**MVP 3B.3a · Separate authorization required.** Use the
[private Node service prerequisites](#test-a-private-node-service) and a regular account with
matching real and effective user IDs. Review the
[observer](../../tests/verification/opencode/processObserver.ts). Authorize this exact command, its
temporary files, listeners, subprocesses and cleanup:

```sh
node tests/verification/opencode/boundary.ts --native-boundary --early-crash-experiment
```

This runs one trial with the same disposable fixtures, sandbox profile, TCP and Unix controls and
private loopback exchange. The Node host performs the isolation checks. It starts one detached
worker and announces only that spawning succeeded. The worker waits on stdin without inheriting
either output pipe or reporting its identity. This trial tests recovery, not worker initialization.

1. Outside the sandbox, the supervisor starts `/usr/bin/pgrep` up to three times. It requires one
   direct child, checks that child leads its own group under the same account and checks the direct
   children again. Each query allows 750 ms, 32 bytes of numeric output and no stderr. Allow up to
   500 ms more for forced helper closure. No command lines, process IDs or output enter the report.
2. With the group present, the supervisor sends `SIGKILL` to the owned host. The worker loses its
   input pipe. Only signal zero checks the group. Require host closure and group disappearance
   within six seconds of releasing the spawn, before the worker's eight-second watchdog can expire.
   The service trial's overall and shutdown limits still apply.
3. Share only the JSON result. Require `trial: "early-loss"`, `phase: "shutdown"`, passing
   `closure`, `controls` and `cleanup`, and `outcome: "pass"`. `live` remains `"blocked"`. Failure
   in `observation` means the supervisor could not confirm a live worker group. If identity or
   closure is uncertain, preserve the fixtures for [manual recovery](#run-the-synthetic-check).

A pass covers controlled host loss **after** independent observation. A crash before observation
finishes can leave an unidentified child. See the
[remaining isolation requirements](../plans/opencode-isolation.md#stop-before-live-execution).

## Interpret shutdown failures

**MVP 3B.3b.** Both Node service experiments report `steps.recovery` when the supervisor cannot
confirm closure. Read the three fields together:

- `host`: `closed` means Node observed the host's `close` event. `exit-only` means the host exited
  but stream closure was unconfirmed. `unconfirmed` means even exit was uncertain.
- `group`: `not checked` means host closure timed out. `unidentified` means the supervisor lacked a
  verified worker ID. Otherwise, the last signal-zero check found the group `present` or `gone`, was
  `denied` or returned another error (`check-error`).
- `deadline`: `host` or `group` identifies the two-second limit that expired. `early-window` means
  the six-second limit from spawn release applied first. `none` means the check failed without
  reaching a recovery deadline. `steps.overall: "timeout"` separately flags the 20-second limit.

For example, `host: "closed"`, `group: "gone"` and `deadline: "group"` mean the first evidence of
disappearance came too late. `present` describes the last check, not the group's current state.
Neither result permits cleanup. Preserve the private tree until ownership and closure are
independently established. Do not widen permissions or repeat a trial without review and separate
authorization. A new run cannot confirm closure for a previous run.

## Verify listener ownership

**MVP 3B.3c · Separate authorization required.** Use the
[private Node service prerequisites](#test-a-private-node-service) and a regular account with
matching real and effective user IDs. Review the
[connection checks](../plans/opencode-isolation.md#verify-the-private-connection). Authorize this
exact command and its temporary effects before running it in a clean external terminal:

```sh
node tests/verification/opencode/boundary.ts --native-boundary --listener-ownership-experiment
```

This runs one normal shutdown trial with the disposable fixtures, TCP and Unix controls, sandboxed
Node host and detached worker described above. It uses the same sandbox and service deadlines. The
supervisor also runs the system-owned `/usr/sbin/lsof` outside the sandbox up to twice. Both queries
select the host PID and the chosen IPv4 loopback TCP port. Each allows 750 ms, 512 bytes of field
output, no stderr and up to 500 ms more for forced closure. The report omits process IDs, ports and
helper output.

1. `ownership: "listener-failed"` means the supervisor could not verify one matching listener and
   stopped before connecting.
2. Connect once. Require the host's accepted socket to match both ends of this connection before
   sending the disposable challenge. On `ownership: "connection-failed"` the supervisor stops
   without sending the challenge. `ownership: "helper-unconfirmed"` means a helper did not confirm
   closure. Preserve the private tree for [manual recovery](#run-the-synthetic-check).
3. Share only the JSON result. Require `trial: "ownership"`, `phase: "shutdown"`, passing
   `ownership`, `closure`, `controls` and `cleanup`, and `outcome: "pass"`. A successful ownership
   check alone does not prove the exchange or shutdown succeeded. `live` remains `"blocked"`.

## Verify private storage

**MVP 3B.3d · Separate authorization required.** Use the
[private Node service prerequisites](#test-a-private-node-service). Review the
[storage boundary](../plans/opencode-isolation.md#isolate-private-storage) and authorize this exact
command and its temporary effects before running it in a clean external terminal:

```sh
node tests/verification/opencode/boundary.ts --native-boundary --private-storage-experiment
```

The supervisor creates a fresh home, XDG directories, registry, settings and two synthetic projects.
It launches one sandboxed Node process with the literal root read exception and
`--preserve-symlinks-main`. The [profile](../../tests/verification/opencode/nativeLaunch.ts) allows
reads of the synthetic checkouts. It grants no network, fork or unlink access.

1. Require permission denials for write opens on the staged script, client and ancestor settings,
   registry, policies and documents. Also require denial of ancestor settings reads and unexpected
   file creation in the data, configuration and runtime directories.
2. Create seven private files representing a database, its WAL and shared-memory files, a log,
   cache, state and temporary data. Allow eight seconds, 64 bytes of stdout for the receipt, no
   stderr and up to two seconds for forced closure. The overall limit is 20 seconds.
3. After closure, verify the complete inventory before cleanup. If controls, closure or inventory
   fail, preserve the tree for [manual recovery](#run-the-synthetic-check). A cleanup failure can
   leave a partially removed tree. Never retry with broader permissions.

Share only the JSON result. Require `trial: "storage"`, `phase: "shutdown"`, passing `controls`,
`closure`, `inventory` and `cleanup`, and `outcome: "pass"`. The receipt stays private. This trial
does not run SQLite or OpenCode. `live` remains `"blocked"`.

## Verify checkout access

**MVP 3B.3e · Separate authorization required.** Use the
[private Node service prerequisites](#test-a-private-node-service). Review the
[allowed files](../plans/opencode-isolation.md#check-adapter-and-registry-access) and keep the
trusted checkout idle during the trial. Authorize this exact command and its temporary effects
before running it in a clean external terminal:

```sh
node tests/verification/opencode/boundary.ts --native-boundary --checkout-access-experiment
```

The supervisor creates a disposable home, XDG directories, settings, registry and synthetic
projects. It stages one Node probe with `--preserve-symlinks-main`. The sandbox retains the literal
`/` read exception, which can expose top-level names. It grants no network access, forks or writes
to the checkout or fixtures.

1. Import Lore's adapter and a simulated location editor. Check workspace metadata and require
   permission denials for reads of ancestor settings, client settings and both control documents.
   Require denial of write opens on the staged probe, registry and both policies.
2. Check the read-only commands for Atlas and Meridian, including the format of `--expect-binding`,
   and dispose of both registrations. Require no registration for a nested checkout, an unlinked
   directory, a missing policy or a remote workspace. The probe never runs the commands or loads the
   OpenCode SDK.
3. Allow eight seconds, 64 bytes of stdout, no stderr and up to two seconds for forced closure. The
   overall limit is 20 seconds. After closure, recheck the checkout files and private tree before
   cleanup.

Share only the JSON result. Require `trial: "checkout"`, `phase: "shutdown"`, passing `checkout`,
`controls`, `closure` and `cleanup`, and `outcome: "pass"`. `live` remains `"blocked"`. Preserve
uncertain fixtures for [manual recovery](#run-the-synthetic-check). Never expand permissions to
retry.

### Diagnose checkout failures

**MVP 3B.3f.** The
[first trial](../../packages/docs-public/reference/client-compatibility.md#mvp-3b3e-checkout-access)
reported `checkout: "imports"`. That label covered five stages. A separately authorized rerun uses
the same command and permissions and reports the last stage entered in `steps.checkout`:

| Stage            | What to check                                                                    |
| ---------------- | -------------------------------------------------------------------------------- |
| `init`           | Arguments, staged script location, working directory and disposable environment. |
| `adapter-import` | Node resolution and loading of Lore's adapter and its dependencies.              |
| `helper-import`  | Loading the simulated location editor.                                           |
| `exports`        | Both modules must export the expected functions.                                 |
| `construct`      | Creating the plugin with the read-only launch paths.                             |

Later stages are `metadata`, `protection`, `linked` and `inactive`. A caught probe failure can
report `steps.checkoutError` and `steps.operation`, for example `EACCES` and `lstat`. Only fixed
labels are accepted. `syntax` identifies a syntax error without a recognized code. `other` and
`unknown` mean the error or operation could not be classified. The supervisor omits paths, error
messages and stacks. A permission error alone does not identify which rule caused it.

`sources` covers preparation and rechecking files. `launch` covers starting and observing the
process. `invalid` means the reply failed validation. `phase: "shutdown"` with `closure: "pass"`
means the supervisor received the result after process closure. Check `controls` and `cleanup`
separately. An early failure leaves `controls: "fail"` even if the probe never tested protected
files.

### Test an empty working directory

**MVP 3B.3g · Separate authorization required.** The
[diagnostic rerun](../../packages/docs-public/reference/client-compatibility.md#mvp-3b3f-checkout-diagnostics)
reported `EPERM` from `uv_cwd` before either import. Review the
[working directory exception](../plans/opencode-isolation.md#isolate-the-working-directory) and use
the [checkout prerequisites](#verify-checkout-access). Authorize this exact command and its
temporary effects before running it in a clean external terminal:

```sh
node tests/verification/opencode/boundary.ts --native-boundary --checkout-cwd-experiment
```

The supervisor creates a fresh private tree with one extra empty directory, `home/cwd`. It starts
the probe there and permits reading that exact directory, including listing its names. The grant
does not extend to its children or parent. The probe checks its working directory before importing
the adapter. The same checkout checks, limits and cleanup rules apply. An unexpected entry prevents
cleanup. Preserve uncertain fixtures for [manual recovery](#run-the-synthetic-check).

Share only the JSON result. Require `trial: "checkout-cwd"`, `phase: "shutdown"`, passing
`checkout`, `controls`, `closure` and `cleanup`, and `outcome: "pass"`. `live` remains `"blocked"`.
If it fails, use the [checkout diagnostics](#diagnose-checkout-failures). Each trial applies only to
its own fixtures.

## Verify sandboxed MCP sessions

**MVP 3B.3h · Separate authorization required.** Use the
[checkout prerequisites](#verify-checkout-access) and review the
[two sandbox profiles](../plans/opencode-isolation.md#isolate-two-mcp-sessions). Keep the trusted
checkout idle. Authorize this exact command and its temporary effects before running it in a clean
external terminal:

```sh
node tests/verification/opencode/boundary.ts --native-boundary --mcp-sessions-experiment
```

The supervisor creates a disposable home, XDG directories, registry, settings and synthetic
projects. It starts two Node processes in `home/cwd` with the real Lore MCP entrypoint and separate
`--workspace` values. Both use `--read-only` without extra Node flags. This direct launch does not
exercise the plugin's binding assertion. The literal `/` read exception can expose top-level names.
Neither server can fork, use the network or write to the fixtures. The trial uses stdio throughout
and does not start OpenCode.

1. Initialize both sessions. Check the five read-only tools, project categories and ADR settings.
2. Read `common.md` in each session and require the matching project content. Call `write_doc` and
   `edit_doc` directly against that disposable file in each session. Require both read-only errors.
3. Close both inputs and require clean exits. Recheck the source files and disposable tree before
   cleanup.

Each server has five seconds for its first reply, ten seconds total and a 128 KiB output budget. Any
stderr fails the trial. Allow two seconds for shutdown and up to two more to confirm a forced stop.
The overall deadline is 20 seconds.

Share only the JSON result. Require `trial: "mcp"`, `phase: "shutdown"`, passing `mcp`, `controls`,
`closure` and `cleanup`, and `outcome: "pass"`. `live` remains `"blocked"`. On failure, `steps.mcp`
identifies the last stage: `sources`, `launch`, `initialize`, `read`, `mutations`, `finish` or
`fixtures`. `initialize` includes tool discovery and `describe_docs`. `sources` also covers the
post-exit comparison. `steps.issue` may classify stderr without exposing it. Preserve uncertain
fixtures for [manual recovery](#run-the-synthetic-check).

## Plan a live run

**Automated live verification remains blocked.** Start with the
[first read](../plans/client-verification.md#first-opencode-read): one fresh Atlas conversation, one
unlinked control and restoration. The
[passing MCP trial](../../packages/docs-public/reference/client-compatibility.md#mvp-3b3h-sandboxed-mcp-sessions)
used two direct children. The
[2.5.1 candidate](../../packages/docs-public/reference/client-compatibility.md#mvp-3b-live-verification)
would own their launches. There is no live switch. Use the
[readiness review](../plans/opencode-isolation.md#live-readiness-review) in this order:

1. **Check feasibility first.** Identify how to track the child before the host can disappear,
   enforce separate child permissions and observe negotiation on the client-launched connection. If
   any is unavailable on the existing account, record the gap and stop before building a driver.
2. **Prove the boundary on disposable fixtures.** Test
   [host loss during spawn](../plans/opencode-isolation.md#account-for-detached-children),
   [private storage](../plans/opencode-isolation.md#minimize-private-storage) and
   [workspace launches](../plans/opencode-isolation.md#limit-host-and-child-access) together.
   Require the same denial checks for the host and its children, including unrelated TCP, Unix and
   macOS services. Confirm every exit before cleanup. Native trials need separate authorization.
3. **Review one exact exercise.** Once those checks pass, review a directly supervised private
   server, the executable digest, fixed loopback port, fresh credential, bounded output, time and
   storage limits, and restoration procedure. [Verify ownership](#verify-listener-ownership) on
   every connection before authentication. Require separate authorization before starting OpenCode
   or publishing the disposable plugin.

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
   independently with
   [workspace diagnostics](../../packages/docs-public/guides/workspace-selection.md#verify-a-link).
4. Supervise the private server directly in `serve --stdio` mode with the reviewed address and port.
   The CLI's `--standalone` mode requests a dynamic port and does not isolate storage. Confirm the
   server belongs to this run and that observations target it. Do not use automatic shared-service
   discovery. Confirm the baseline registration works and no Lore tools or instructions are present.

## Verify discovery and connection

1. In a separate negative fixture, an existing global `lore` registration, even if disabled, must
   block [preflight](../../src/clients/opencode/preflight.ts) without changing any file. Use the
   clean baseline for the successful case.
2. Preview publication. Confirm no changes. Use the harness to publish `opencode/plugins/lore.ts`
   and its private receipt `lore/opencode-plugin.json` under the disposable configuration base.
   Repeat publication and verify the same file identities and bytes, with no duplicate server.
3. Observe actual global plugin discovery, host resolution of `@opencode/plugin`, import of the
   trusted checkout, session event subscription, permission and session hooks, and both MCP and tool
   transforms. Verify discovery on reload and on a fresh private server start. A
   [synthetic host](../../tests/helpers/adapterHost.ts) cannot supply this evidence.
4. Open the Atlas subdirectory. Check `GET /api/mcp` for that directory on the verified private
   server. Confirm the actual launch uses that local `ctx.location.directory`, pinned Node and
   server paths, the disposable `XDG_CONFIG_HOME`, `--read-only`, `--expect-binding`, `pool: false`,
   `codemode: false` and `protocol: "legacy"`. Verify the assertion matches the fixture and survives
   retries without recording its value. Observe a classic `initialize` exchange and acceptance of a
   [supported revision](../../packages/docs-public/reference/mcp-compatibility.md#session-and-transport).
   A [snapshot by name](../../packages/docs-public/reference/opencode.md#connection-evidence) alone
   is insufficient.

## Exercise routing and access

These checks extend the first read. Use fresh local conversations throughout. Check the first prompt
and stored messages as well as tool results. Any cross-project content in independent conversations
fails the exercise.

Keep both linked locations open **on the same private server**. Two independent servers cannot
demonstrate isolation within one host. If the selected client surface cannot open both locations on
that server, record the gap. Do not switch to a workstation service.

- **Concurrent reads:** verify distinct MCP processes. Interleave `read_doc` calls for `common.md`.
  Each location must return only its own sentinel.
- **Project metadata:** compare `describe_docs`, instructions, category counts and decision previews
  with the expected policy. Neither location may see the other's metadata.
- **Read-only access:** check the
  [five read tools](../../packages/docs-public/reference/mcp-compatibility.md#tool-behavior) in the
  underlying MCP catalog, even for Atlas. Check how OpenCode groups or filters them. Neither
  mutation may be exposed. Confirm direct mutation denial on disposable data and unchanged bytes.
  Record a [client-side refusal](../plans/opencode-isolation.md#what-the-client-can-establish)
  separately from a rejection returned by Lore.
- **Denied locations:** on fresh setup, the unrelated directory, unlinked nested checkout, ambiguous
  mapping and stale policy must get no Lore registration or metadata. A location with `workspaceID`
  is ineligible.
- **Name collision:** preserve `lore`, activation-shaped and normalized aliases, including disabled
  entries. Check for attached clients shadowing the configured name. Require distinct names across
  setups and stable names across replay. Record only the comparison outcomes.
- **Direct reads:** observe a new local session, five wrapped direct tools and permission checks for
  the old and generated actions. Deny each action separately. Confirm an unwrapped executor cannot
  dispatch. Hold a call during cancellation and another through unload and replacement. Check the
  destination's stored messages as well as the callback result.
- **Reconnection:** disconnect and reconnect one location, then reload the plugin. Check both
  locations for correct bindings, no duplicate processes and no cross-project results.

Use separate fixtures for conflicting settings, stale policies and registry changes. After changing
a synthetic link, verify that an existing process keeps its original authority until closed. End it
and require a new process to resolve the current link. See the
[session boundary](../../packages/docs-public/architecture/security-and-isolation.md#checks-by-operation).

**After the MVP**, before supporting [live switching](../plans/roadmap.md#live-project-switching),
exercise idle and queued moves, forks, archives and resumes between linked and unlinked locations.
Check that the host blocks transfer or starts clean, including instructions, history and pending
replies. Record these checks as deferred, never as a pass for the fresh conversation workflow.

## Restore and check closure

1. On a normal run, keep the private server open. Preview restoration, then have the harness restore
   the unchanged owned pair. Verify that the transform unloads and the owned MCP processes exit.
   Check `GET /api/mcp` for both locations and confirm unrelated registrations still work. Forced
   server shutdown cannot count as successful plugin unload.
2. Confirm the loader and receipt are absent. A plugin directory created by Lore should disappear
   only if empty. Repeat restoration and expect a no-op. Compare settings, registry, policies,
   documents and unrelated plugins with the baseline, preserving any deliberate unrelated changes.
   Restart only the disposable host and verify Lore stays absent.
3. In a separate disposable trial, interrupt the exercise and check recovery. A replaced loader,
   incomplete pair or uncertain lock must stop automatic restoration. Follow
   [conflict recovery](../../packages/docs-public/guides/opencode-adapter.md#recover-a-conflict);
   never reconstruct ownership or overwrite newer files. Record any unresolved state as a failure.
4. On every exit, stop only processes owned by the run within the shutdown deadline. If normal
   restoration would be unsafe, contain the private host first and preserve conflicting state.
   Remove only confirmed disposable artifacts after checking recovery. Submit sanitized outcomes
   against the
   [verification gate](../../packages/docs-public/reference/client-compatibility.md#opencode-verification-gate).
