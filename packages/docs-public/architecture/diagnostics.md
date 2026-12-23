# Diagnostic evidence

The [CLI](../reference/cli.md) reports independent observations. A running CLI can find its local
server, an inspected file can contain a registration, a new server can respond, and a client can
report a connection. Each observation has its own source. None grants project authority. See
[ADR 0006](../../../docs/decisions/0006-mcp.md).

## From command to report

1. The [argument parser](../../../src/cli/arguments.ts) validates all options. Help and version
   return immediately. The [collector](../../../src/diagnostics/status.ts) checks Node and the
   server in the [running installation](../../../src/runtime.ts): `server.ts` in a checkout or
   `server.js` in the npm package. It never searches `PATH` for a server.
2. `--config` supplies an explicit policy. `status --project` selects an immutable
   [registry record](registry.md) by ID. `status --workspace` selects one by
   [checkout ownership](configuration.md#resolution-contract).
3. The [OpenCode](../../../src/clients/opencode/registration.ts),
   [Claude Code](../../../src/clients/claude-code/registration.ts),
   [Antigravity](../../../src/clients/antigravity/registration.ts),
   [Cursor](../../../src/clients/cursor/registration.ts) and
   [VS Code](../../../src/clients/vscode/registration.ts) adapters share a
   [bounded file reader](../../../src/clients/configuration.ts) and
   [registration selection](../../../src/clients/selection.ts). The
   [bounded stdin reader](../../../src/clients/input.ts) accepts optional OpenCode and Claude Code
   snapshots or one required [Codex registration export](../reference/codex.md). All adapters
   [compare direct Node launches](../../../src/clients/launch.ts) without executing them.
   Registration names stay inside the adapter. Only selected facts reach the report. For a named
   target, argument comparison uses both recorded paths, even when a client omits `--root`. For a
   workspace, comparison uses the literal workspace selector. Only the checkout checks global
   OpenCode [adapter ownership](client-integrations.md#publication-and-restoration) on disk. It
   never loads the plugin or infers that its transform is active.
4. After any wait for client input, [binding validation](../../../src/projects/verifyBinding.ts)
   checks the policy and root with the [session factory](../../../src/projects/projectSession.ts).
   Workspace selection also rechecks the directory and checkout boundaries. Failure leaves the probe
   untested. On success the parent passes the canonical policy path and root to a new read-only
   server, which binds again before accepting requests. The root assertion catches a changed policy
   pointing elsewhere. This is not a lock on the policy or filesystem.
5. The [probe](../../../src/diagnostics/probe.ts) starts the running Node executable directly with
   the installation's server, piped stdio and `--read-only`. Its only environment setting is
   `POSTHOG_TELEMETRY=0` to exclude probe activity from analytics. It never forwards a
   registration's executable, environment or access flags.
6. The [diagnosis](../../../src/diagnostics/doctor.ts) classifies the facts. Both commands use the
   same failure criteria. The [renderer](../../../src/cli/output.ts) separates findings from
   recovery steps. It has no access to raw protocol frames or client settings.

## Probe lifecycle

The [protocol checker](../../../src/diagnostics/probeProtocol.ts) requests `2025-06-18`, verifies
the negotiated version, tool capability and `lore` identity, then sends `notifications/initialized`
and `ping`. It checks response IDs and requires exactly the five read-only names with object input
schemas from `tools/list`. It calls only `describe_docs` to check identity and `readOnly`. A
successful result also requires a clean exit after closing stdin.

The child has a five-second deadline and a 2 MiB aggregate stdout budget. Malformed, incomplete or
extra responses, unexpected stderr, timeout and interruption fail the probe. The parent stops a
failed child and waits for its streams to close. Client input has a separate five-second deadline;
neither deadline covers synchronous filesystem preflight.

Earlier verified facts survive a later failure. For example, exhausted decision numbers prevent a
successful description but leave the handshake and tool count visible. The mode stays unknown in
that case. A successful probe establishes reachability for one fresh session only.

[Process tests](../../../tests/integration/cli.test.ts) exercise the complete path. The
[isolation suite](../../../tests/isolation/diagnosticsIsolation.test.ts) checks overlapping
synthetic projects, conflicting roots and untrusted registrations. Client installation follows the
[roadmap](../../../docs/plans/roadmap.md).
