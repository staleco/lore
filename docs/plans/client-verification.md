# Client verification plan

**[Personal MVP](personal-mvp.md) client track.** All six clients can be inspected. Only OpenCode V2
has a candidate adapter and
[synthetic exercise](../guides/verify-opencode.md#run-the-synthetic-check). The
[compatibility record](../reference/client-compatibility.md) owns the current evidence and blockers
for each client.

## Decide what the evidence supports

Verify the first OpenCode workflow before returning to Codex CLI and Antigravity. Defer Claude Code,
Cursor and VS Code until after the personal MVP. A blocked candidate stays at its last demonstrated
level. Record the missing proof before moving on. Apply
[proposed ADR 0010](../decisions/0010-client-integrations.md) to each candidate: identify the
trusted binding, who owns the registration and how to undo only Lore's changes.

1. **Define the target.** Select one client surface, exact client and SDK versions, operating system
   and architecture, execution host and service mode. Record the Lore revision and any local
   changes. Use the [pinned toolchain](../../CONTRIBUTING.md#local-setup). Identify the applicable
   synthetic checks and review their results. Require a reviewed isolation and recovery procedure.
2. **Authorize one exercise.** The maintainer specifies the candidate, environment, permitted
   commands, temporary changes, time limits and restoration. Use synthetic data only. If isolation
   or ownership cannot be demonstrated, stop before publishing anything or starting a client.
3. **Observe the actual client.** Verify discovery, binding, protocol negotiation, read-only tools,
   concurrent locations, denied locations, collisions and reconnection. Use the client-specific
   prerequisites in the compatibility record. A successful independent probe or matching server name
   cannot establish which project the client reached.
4. **Restore on every outcome.** Confirm both closure of owned connections and preservation of
   baseline registrations, unrelated settings, registry data and project files. Treat incomplete
   cleanup as a failure. Follow the client's conflict procedure if ownership is uncertain.
5. **Review the result.** A maintainer may propose installation support only for a combination that
   passed. Enabling it requires a separate reviewed change that restricts support to that
   combination. A developer still previews and consents to each installation. An adopter separately
   authorizes a [pilot and rollback](roadmap.md#adoption-and-rollback).

Stop the exercise immediately on unexpected access, cross-project data, lost settings, an unintended
host or a process outside the isolation boundary. Proceed only to safe containment and recovery.
Report suspected disclosure through the [private channel](../../SECURITY.md).

## Disposable harness requirements

The [Phase 6H harness](../../tests/verification/opencode/run.ts) accepts only a synthetic run with
publication and cleanup consent. The [public CLI](../../src/cli/client.ts) refuses OpenCode
installation while support is in preview. The following requirements also apply to any live
extension. A reviewed execution boundary, exact build selection and separate authorization are
prerequisites for Phase 6I. For the personal MVP, evaluate a native run on the existing macOS
account using isolated temporary state. A different `HOME` alone cannot establish isolation. If the
client can reach existing services or user settings, keep live verification blocked.

The [MVP 3A preflight](../guides/verify-opencode.md#check-the-native-boundary) tests a restricted
Node process against disposable settings and a loopback service. Its native execution requires
separate authorization. Record its outcome independently of client verification. Before a live run,
review all additional permissions needed for client storage, local IPC, SDK discovery and MCP
children. Prove isolation and recovery again with those permissions. A private server alone does not
isolate storage or prevent access to other services.

For OpenCode, apply the [private server isolation plan](opencode-isolation.md) before a live
exercise. Keep synthetic, native Node and actual client evidence separate. The existing harness and
installer exercise only the [global plugin preview](opencode-isolation.md#global-plugin-preview).

- Keep the live entrypoint out of ordinary tests, CI and the public CLI. Require explicit opt-in for
  the authorized client build. Refuse arbitrary target homes, registries and service endpoints.
- Allocate a fresh private root. Create synthetic projects, a registry and client state within it.
  Validate canonical paths, ownership and separation before each change. Start with an allowlisted
  environment. Prove that client discovery, storage and child processes stay isolated, including
  configuration inherited from ancestors. Stop if the host cannot enforce this.
- For the global preview, use the [installer](../../src/clients/opencode/installation.ts) only
  against that generated registry. Require a successful preview and consent covering publication and
  cleanup. Keep the public gate closed. Never hand-write a loader or receipt, substitute the SDK
  during a live run or change the support constant for testing.
- Set finite startup, scenario, shutdown and overall deadlines, child counts and output byte limits
  before launch. Track owned processes and files. On timeout, cancellation or overflow, stop the
  exercise and use a bounded recovery path. Preserve uncertain state for private review.
- Before live use, test refusal of missing opt-in, unsafe paths, inherited service connections and
  ownership changes. Simulate child failures, excess output, timeouts and interruption. Verify
  repeatable cleanup and the public installation refusal using synthetic fixtures.

## First OpenCode read

**Proposed, blocked after the [MVP 3H review](opencode-isolation.md#session-isolation).** The
smallest useful observation is a real OpenCode session finding and reading one synthetic document
while an unlinked session has no Lore access. This is the first part of the
[live runbook](../guides/verify-opencode.md#plan-a-live-run), not a separate way to approve
installation. Require the [disposable harness](#disposable-harness-requirements), the
[private server prerequisites](opencode-isolation.md#live-readiness-review) and separate approval of
the exact run, temporary publication and restoration. No live entrypoint exists.

1. Establish the [baseline](../guides/verify-opencode.md#establish-the-baseline) with a fresh
   database, isolated settings and the existing
   [fixtures](../../tests/verification/opencode/fixtures.ts). Preview and publish the owned loader
   only in that disposable configuration. Confirm real SDK loading and the effective launch. Stop on
   any unexpected registration or service connection.
2. Open fresh sessions on the same private host in Atlas and its unlinked nested checkout. Require
   no Lore registration, instructions, schemas or results in the nested checkout. In Atlas, verify
   the negotiated protocol, read-only instructions and five direct tools. Confirm the activation
   observed the local session's creation before its first request. Observe the session call
   `search_docs` and `read_doc` for `common.md` and receive only Atlas's sentinel. Record only
   outcomes. A direct server probe or a connection label cannot establish routing.
3. On success or failure, follow
   [restoration and closure](../guides/verify-opencode.md#restore-and-check-closure). Verify unload,
   process exits, unchanged documents and settings, removal of the owned pair and preservation of
   the unrelated registration. Preserve uncertain state and mark recovery failed if ownership or
   exit cannot be confirmed.

Keep the result at level 4 pending the
[remaining scenarios](../guides/verify-opencode.md#exercise-routing-and-access). Include a
warm-cache case: close Atlas, relink its checkout to Meridian and reopen the **same path** with the
same disposable client database. Check the first prompt before a delayed or failed connection, then
after reconnection. No Atlas schema, instruction, history or late reply may appear. Repeat with the
link removed. Verify concurrent projects, movement, denial and rollback separately. Mark
unobservable steps blocked. Ordinary shared-service startup requires its own isolated exercise.

## Supervised OpenCode session

**Proposed, blocked before live execution.** Apply the same isolation, authorization, ownership and
recovery requirements to [ADR 0011](../decisions/0011-supervised-opencode.md). The existing
[loader](../../src/clients/opencode/artifact.ts) registers an MCP server, not native tools. Require
a separately reviewed disposable loader, preview and ownership-checked restoration before any
publication. Never substitute a hand-written plugin or enable the public installer for a test.

Record both sides of each operation:

- **Launcher to Lore.** Reuse the [protocol checks](../../tests/verification/opencode/evidence.ts)
  on the exact stdio connection used for reads. Verify instructions, negotiated version, catalog and
  direct denial of both mutations. No probe on another connection counts.
- **OpenCode to launcher.** Observe the real SDK loading, effective tool names, a session invoking
  search and read, the corresponding requests reaching the bound server and the right results
  returning to that session. Calling a captured callback directly cannot establish host routing.
  Verify denied locations get no tools or project data. Run two independent pairs concurrently.
- **Lifetime.** Demonstrate that a second session or move cannot inherit access or history. Test
  cancellation during a read, unload, host loss, stale calls and a fresh restart after relinking.
  Confirm no old result crosses the restart and the other pair continues. Verify closure of both
  processes and exact restoration on success and failure.

These checks qualify only the tested private surface. A scripted response in a real host would
exercise tool dispatch but would not demonstrate daily interactive use, a live model connection,
OpenCode's own MCP negotiation or write support.

## Verification record

Use one record per combination. Mark each required scenario `pass`, `fail`, `blocked` or `not run`.
A pass requires observed results for every required scenario, including restoration. Missing
evidence blocks promotion. A failed run remains failed even if recovery succeeds.

```text
Date / reviewer role:
Client / surface / exact build / SDK:
OS version / architecture / execution host / service mode:
Lore revision / local changes / Node.js / pnpm:
Authorized scope / limits / synthetic checks:
Scenario | expected result | observed result | outcome
Isolation and baseline | ... | ... | ...
Discovery and negotiated protocol | ... | ... | ...
Binding, instructions and read-only catalog | ... | ... | ...
Concurrent, nested and denied locations | ... | ... | ...
Collisions, reload and reconnection | ... | ... | ...
Process closure and exact restoration | ... | ... | ...
Overall outcome / limitations / missing evidence:
Maintainer decision / supported scope, if any / next review trigger:
```

Keep only sanitized outcomes in Lore's compatibility record. Exclude credentials, workstation paths,
session identifiers, configuration dumps, document contents and raw logs. Keep private operational
evidence with its owner. Reverify before extending support to a different build, platform, surface,
host or service mode, or after changes to loading, binding, launch, protocol or restoration. Reopen
the decision if a regression invalidates earlier evidence.
