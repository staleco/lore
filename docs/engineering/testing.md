# Testing strategy

## Available now

`pnpm test` runs Vitest in Node. `pnpm test:boundaries` selects the
[repository checks](../../tests/boundaries/repository.test.ts). They verify private package
settings, pinned development tooling, import boundaries, symlinks and common indicators of
adopter-specific fixtures. Pattern checks cannot establish the provenance of a document. Review new
content before committing it.

The engine suites use [disposable projects](../../tests/helpers/syntheticProject.ts) with different
decision policies, access modes and byte limits. Run focused suites from the repository root:

```sh
pnpm exec vitest run src/policy/ src/projects/
pnpm exec vitest run src/filesystem/
pnpm exec vitest run src/core/
pnpm exec vitest run tests/isolation/projectIsolation.test.ts
```

The [isolation suite](../../tests/isolation/projectIsolation.test.ts) interleaves two live engine
instances in one process. The [publication tests](../../src/filesystem/writeFile.test.ts) inject a
competing creation and an interrupted rename at the filesystem boundary.

Run `pnpm check` for the complete local gate. CI installs with the frozen lockfile on Linux and
macOS. Neither environment should require a client, a machine registry or a sibling repository.

## MCP checks

- `pnpm test:mcp` checks startup, negotiation, schema generation, validation, dispatch and framing.
- `pnpm test:integration` runs the [Node entrypoint](../../src/mcp/server.ts) from an unrelated
  directory and checks stdout, stderr, failure handling and shutdown.
- `pnpm test:compatibility` checks [tool contracts](../../tests/compatibility/mcpContract.test.ts),
  [stabilization recovery](../../tests/compatibility/stabilization.test.ts),
  [CLI/registry/MCP contract freeze](../../tests/compatibility/contractFreeze.test.ts), the
  [CLI JSON contract](../../tests/compatibility/cliJsonContract.test.ts), the
  [persisted format contract](../../tests/compatibility/persistedContract.test.ts), the
  [skill prompt contract](../../tests/compatibility/skillPromptContract.test.ts) and the
  [progress recovery suite](../../tests/compatibility/progressRecovery.test.ts) against independent
  expectations for read-only and writable projects. The
  [stabilization readiness ledger](../plans/stabilization.md) maps these suites to the Phase 7/8
  exit criteria and outstanding external evidence.
- `node tests/verification/mcp/dualConsentWrite.ts --synthetic` runs a standalone disposable
  dual-consent `write_doc` / `edit_doc` and read-only denial check with sanitized JSON output.
- `pnpm test:isolation` includes the engine suite and
  [simultaneous MCP processes](../../tests/isolation/mcpIsolation.test.ts).

The [process helper](../../tests/helpers/mcpProcess.ts) starts each child with an empty environment
or just a disposable `HOME` and `XDG_CONFIG_HOME` for workspace launches. It reads responses
individually and enforces a ten-second process lifetime with cleanup on test failure.

## CLI and diagnostic checks

Run `pnpm exec vitest run tests/installation/ --no-file-parallelism` for
[per-user setup](../../tests/installation/cliLink.test.ts). The tests run the setup scripts in
bounded Node processes with disposable homes and a restricted `PATH`. They invoke the linked command
from an unrelated directory, probe a synthetic workspace and verify that repeated setup and removal
preserve unrelated files. Conflict cases include broken and replaced links, modified receipts,
unsafe directories and abandoned locks. No workstation installation is required.

For the standalone npm package, the [smoke tests](../../tests/ci/npm-smoke.test.ts) and
[lifecycle tests](../../tests/ci/npm-lifecycle.test.ts) use synthetic executables and protocol
responses. On a native Intel Mac, run `pnpm smoke:npm` separately to
[verify the installed artifact](../plans/npm-distribution.md#3-verify-the-installed-artifact). The
runner builds the tarball and tests it outside the checkout with a disposable npm prefix.

- `pnpm test:cli` covers argument validation, usage, reports, exit codes and separate streams.
  [Command help tests](../../src/cli/help.test.ts) check equivalent forms, nested topics, examples
  and side-effect-free dispatch. [Completion tests](../../src/cli/completion.test.ts) check help
  coverage across zsh, bash and fish, including syntax checks for installed shells.
- `pnpm test:diagnostics` checks binding failures, partial results and probe handling for malformed,
  oversized, interrupted or stalled processes.
- `pnpm test:clients` checks registration selection using
  [synthetic client data](../../tests/helpers/syntheticClient.ts). Cases include OpenCode JSONC and
  snapshots, [Codex exports](../../src/clients/codex/registration.test.ts),
  [Claude Code files](../../src/clients/claude-code/registration.test.ts) and
  [initialization events](../../src/clients/claude-code/connection.test.ts),
  [Antigravity tool filters](../../src/clients/antigravity/registration.test.ts),
  [Cursor substitutions and environment files](../../src/clients/cursor/registration.test.ts) and
  [VS Code format detection and input handling](../../src/clients/vscode/registration.test.ts).

The [CLI process helper](../../tests/helpers/cliProcess.ts) supplies disposable home and
configuration directories and bounds process time and captured output. `pnpm test:integration`
exercises the [CLI and server together](../../tests/integration/cli.test.ts).
`pnpm test:compatibility` covers
[partial probes and client evidence](../../tests/compatibility/diagnostics.test.ts).
`pnpm test:isolation` checks
[simultaneous diagnostic targets](../../tests/isolation/diagnosticsIsolation.test.ts) and verifies
that configured commands are never executed. The Codex cases use one synthetic registration per
process, including a launch pointing at a different linked checkout. The Claude Code cases check
that a conflicting launch, event directory or `CLAUDE_PROJECT_DIR` never selects a probe target. The
Antigravity, Cursor and VS Code cases check conflicting file locations, working directories,
environment settings and launch arguments. No client binary is required.

## Product analytics

Use the [collector tests](../../src/telemetry/telemetry.test.ts) for routine checks. They simulate
HTTPS delivery. The [CLI](../../src/cli/run.test.ts) and [MCP](../../src/mcp/protocol.test.ts) tests
check event selection with synthetic inputs. Keep live ingestion out of automated tests.

### Verify live ingestion

This exercise writes events to PostHog and requires separate authorization. Use the
[telemetry contract](../decisions/0028-product-telemetry.md) to check the results.

1. Check `hog auth status` or the connected PostHog session against
   [posthog.json](../../posthog.json) and confirm query access. Use `project-get` to verify the
   project ID, US ingestion host, public project token and `anonymize_ips: true`. Stop if IP
   discarding is off. For source runs, keep the token in memory and pass it to Lore as
   `POSTHOG_PROJECT_TOKEN`.
2. Record the UTC start time and baseline event counts. Use a disposable home and an explicit
   [synthetic policy](../../tests/helpers/syntheticPolicy.ts) with a small Markdown file. Use
   different synthetic markers for the CLI focus, client name, file path and contents.
3. Leave `POSTHOG_TELEMETRY` unset. Use the checkout's entrypoints with absolute paths. Run
   `node src/cli/main.ts skill show review --focus MARKER --json` without a project selector. Start
   `node src/mcp/server.ts --config ABSOLUTE_POLICY_PATH --read-only`, initialize it with an
   unrecognized client name, send `notifications/initialized`, call `read_doc` and close stdin.
   Bound both processes and observe HTTP request counts and status codes separately from CLI output
   and JSON-RPC frames.
4. Repeat both operations with `POSTHOG_TELEMETRY=0`, then with `POSTHOG_TELEMETRY=1` and
   `DO_NOT_TRACK=1` together. Both controls must still succeed with zero HTTP requests.
5. Query the UTC window with `hog query run` or the connected session. Events can appear at
   different times. HTTP 200 alone does not prove storage. Expect one `lore_command_executed` and
   one `lore_skill_used` under the same random ID, then one `lore_mcp_session_started` and one
   `lore_mcp_tool_called` under a different ID. Check the command, skill, normalized client
   (`other`), tool, outcomes and timings.
6. Check for marker leakage and unexpected properties in memory. Verify `$process_person_profile` is
   false and `$geoip_disable` is true. Check every new event for the absence of `$ip` and geographic
   properties other than `$geoip_disable`. Earlier events can still contain IP addresses. Report
   counts and findings only. Never copy tokens, IDs, IP addresses or raw events into Lore.

To check destination settings alone, send synthetic batches matching the
[event serializer](../../src/telemetry/posthog.ts) and verify their stored properties as above.
Report this separately from checks of Lore's transport, opt-outs or an actual TUI process.

### Verify packaged commands and the TUI

Use the [live ingestion checks](#verify-live-ingestion) for each runtime. Keep this authorized
exercise separate from `pnpm smoke:npm`, which always disables telemetry.

1. On Intel macOS, use the
   [disposable npm environment](../../scripts/release/npmSmoke/environment.ts) and pass the verified
   public token directly to [`smokePackages`](../../scripts/release/package-npm.ts). Use the
   [installation helpers](../../scripts/release/npmSmoke/lifecycle.ts) to save and install the
   candidate offline, check its manifest and resolve both executable links. Run `lore` and
   `lore-mcp` from that prefix outside the checkout. Leave `POSTHOG_PROJECT_TOKEN` unset to test the
   bundled destination. Uninstall and discard the temporary prefix and tarball after the check.
2. Build the [optional TUI](../../packages/docs-public/guides/charm-tui.md) with
   `pnpm run build:tui`. In a bounded terminal session, run
   `node src/cli/main.ts tui --config ABSOLUTE_POLICY_PATH` from the checkout with the runtime
   token. Wait for the synthetic document to appear, press `q` and check that the launcher and its
   read-only server both exit successfully.
3. Count requests for each Node process, including the TUI's child. Test both opt-outs before
   enabling the default in a fresh process. Expect the launcher to report the `tui` command and a
   `browse` launch together. The child reports an MCP session with client `lore-tui` and its tool
   calls under a separate ID. Compare the stored events with the batch counts for each process.

## Registry checks

`pnpm test:registry` checks the schema, canonical bindings, permissions, lock ownership and
[publication failures](../../src/registry/publication.test.ts). Each registry uses a
[disposable developer home](../../tests/helpers/syntheticRegistry.ts) independent of project trees.

- `pnpm test:integration` exercises
  [CLI persistence and concurrent writers](../../tests/integration/registry.test.ts).
- `pnpm test:compatibility` checks
  [independent explicit and named probes](../../tests/compatibility/registry.test.ts).
- `pnpm test:isolation` covers
  [separate homes and redirected roots](../../tests/isolation/registryIsolation.test.ts).

## Workspace checks

Run `pnpm exec vitest run src/projects/workspace.test.ts src/projects/resolveProject.test.ts` for
checkout boundaries, ambiguous links, aliases and registered access. The
[workspace fixture](../../tests/helpers/syntheticWorkspace.ts) uses independent policy trees and
synthetic `.git` markers without invoking Git.

- `pnpm test:integration` checks
  [workspace probes and redaction](../../tests/integration/workspace.test.ts).
- `pnpm test:compatibility` compares
  [explicit and workspace startup](../../tests/compatibility/workspace.test.ts).
- `pnpm test:isolation` checks
  [denied startup and concurrent sessions during relinking](../../tests/isolation/workspaceIsolation.test.ts).

The focused integration, compatibility and isolation commands run files serially to bound peak child
process counts. Sessions and writers within concurrency tests still run together.

## OpenCode adapter checks

- `pnpm test:clients` exercises location transforms, collisions, idempotence, interrupted writes,
  changes by another writer and exact restoration in disposable homes.
- `pnpm test:cli` checks [experimental installation and restoration](../../src/cli/client.test.ts).
  `pnpm test:integration` checks
  [preview, consent and disk evidence](../../tests/integration/adapter.test.ts).
- `pnpm test:compatibility` loads the [generated plugin](../../tests/compatibility/adapter.test.ts)
  in a bounded Node process with a substitute SDK. `pnpm test:isolation` runs
  [two adapter launches](../../tests/isolation/adapterIsolation.test.ts) against independent trees.

These tests publish only in disposable homes. They never change workstation settings, start OpenCode
or establish
[live client compatibility](../../packages/docs-public/reference/client-compatibility.md).

Run the [standalone harness](../guides/verify-opencode.md#run-the-synthetic-check) and its failure
cases together:

```sh
pnpm exec vitest run tests/verification/opencode/ --no-file-parallelism
```

The suite checks consent, service overrides, ownership conflicts, refusal of `--apply` alone,
malformed replies, child failure, cancellation, timeouts, overflow and cleanup. It loads a generated
adapter with a substitute SDK, verifies three denied locations and checks simultaneous MCP sessions
against different policies. Keep real client execution out of tests and CI. A separately authorized
[live exercise](../guides/verify-opencode.md#plan-a-live-run) needs its own
[verification record](../plans/client-verification.md#verification-record).

## Charm TUI checks

- `pnpm exec vitest run src/cli/tui.test.ts` covers `lore tui` and `lore tui onboard` argument
  validation, non-TTY refusal, fail-closed read-only binding before launch, missing-binary guidance
  and `--debug` forwarding.
- `pnpm --filter @staleco/lore-tui run test:go` (requires Go matching
  [`packages/lore-tui/go.mod`](../../packages/lore-tui/go.mod)) runs Go unit and integration tests
  for `internal/debuglog`, `internal/mcp` (against Lore's real Node MCP server on synthetic
  fixtures), `internal/ui` and `internal/wizard`.
- [`.github/workflows/tui.yml`](../../.github/workflows/tui.yml) runs `go test -v ./...` and
  cross-compiles smoke binaries for `darwin/amd64`, `darwin/arm64`, `linux/amd64` and `linux/arm64`.

## Optional reference comparison

For a local comparison, supply the absolute path to a trusted previous Node server entrypoint for
this command only:

```sh
LORE_REFERENCE_SERVER=/absolute/path/to/reference/server.ts pnpm test:compatibility
```

This runs the reference code. It must accept `--config`, support `--read-only` and default to
writable access for the writable case. Each run gets a separate disposable policy and tree. The
harness checks identity consistency within each process, compares schemas without explanatory prose,
and compares policy, tool results and final edits. It checks error envelopes rather than matching
private diagnostic wording. Leave the variable unset for independent checks and CI.

## Add coverage alongside each capability

| Layer           | Location                          | Evidence                                                                                                            |
| --------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Unit            | Colocated `*.test.ts`             | Policy validation, metadata parsing, decision arithmetic, exact edits and error cases                               |
| Filesystem      | Temporary trees owned by the test | Valid reads and writes, exclusions, size limits, traversal, broken links and denied operations without side effects |
| Integration     | `tests/integration/`              | Real Node entrypoints, stdio framing, exit behavior, timeouts and redacted diagnostics                              |
| Compatibility   | `tests/compatibility/`            | Tool schemas and results, protocol negotiation, mode enforcement and identity consistency                           |
| Isolation       | `tests/isolation/`                | Conflicting bindings, separate worktrees, aliases and simultaneous sessions                                         |
| Client adapters | Synthetic client configurations   | Idempotent installation, preservation of unrelated settings and exact restoration                                   |

Add focused suite commands when their first tests land. Keep the default command comprehensive.
Exercise the real Node process for startup and transport behavior; a test runner's TypeScript
transform can mask runtime incompatibilities.

## Fixture discipline

Create small fictional projects in disposable directories. Use distinct policies and sentinel text
with deliberately overlapping relative paths and decision numbers. Run from an unrelated working
directory and isolate configuration, environment and home paths. Clean up temporary trees and child
processes even on failure.

Check both the returned result and the resulting filesystem state. For denied writes, verify that no
file or parent directory was created or modified. For failed selection, inspect initialization and
diagnostics for accidental disclosure. Compare the same synthetic cases on the previous server only
in an optional local exercise; never use private request transcripts as snapshots.
