# Client verification plan

**[Personal MVP](personal-mvp.md) client track.** All six clients can be inspected. Only OpenCode V2
has a candidate adapter and
[synthetic exercise](../guides/verify-opencode.md#run-the-synthetic-check). The
[compatibility record](../../packages/docs-public/reference/client-compatibility.md) owns the
current evidence and blockers for each client.

## Global terminal check

**MVP 3N / 6A / 6B · Core personal-MVP live checks passed; remaining Level 5 checks delayed until
upgraded hardware.** The
[personal read in Lore](../../packages/docs-public/reference/client-compatibility.md#mvp-3n-experimental-global-installation)
succeeded after a reload,
[concurrent reads in Lore and synthetic Atlas](../../packages/docs-public/reference/client-compatibility.md#mvp-6a-concurrent-reads)
succeeded without reload, and
[second-checkout, fresh-restart, dual-consent write/edit and live restoration checks](../../packages/docs-public/reference/client-compatibility.md#mvp-6b-second-checkout-restart-writes-and-restoration)
succeeded without reload (with both Lore processes exiting after restoration). Remaining Level 5
checks (in-flight pending-call cutoff, host history isolation and recorded SDK evidence) are
[delayed until upgraded hardware](roadmap.md#after-a-mac-upgrade). Use the
[global plugin guide](../../packages/docs-public/guides/opencode-adapter.md) on the developer's
existing account. The personal MVP requires ordinary `opencode` startup with the shared service.
Neither the CLI rehearsal nor the temporary plugin is a prerequisite.

1. Record the client build, Lore revision and baseline registrations privately. Agree on the
   synthetic project, registry changes and restoration. Review all linked workspaces because a
   running service can load the global plugin immediately. Obtain separate authorization for
   workstation changes and live client use, including model access and history.
2. Preview and install the global plugin once. Start `opencode` in the linked dashboard checkout. In
   a fresh conversation check the generated connection and inspect both `search_docs` and `read_doc`
   results. Stop on a missing or ambiguous connection, another tool, unexpected access or
   wrong-project content. A probe, connection name or model answer alone cannot establish a pass.
3. On any outcome, follow the agreed
   [restoration steps](../../packages/docs-public/guides/opencode-adapter.md#restore-an-owned-adapter).
   Check the original settings and registrations, confirm the Lore connection and process closed and
   record any unresolved cleanup. Plugin restoration preserves the registry and client history.

Record only sanitized outcomes. Success permits planning concurrent checks. It does not promote the
plugin beyond level 4 or replace the [verified support review](#decide-what-the-evidence-supports).

## Standalone terminal check

**MVP 3M · Deferred until after MVP 6.** The
[temporary plugin](../../packages/docs-public/guides/opencode-adapter.md#try-a-standalone-conversation)
tests local discovery separately. Do not combine it with the global plugin.

- **Authorize one run.** Record the installed OpenCode V2 build and the trusted checkout revision.
  Agree on the two commands in the guide, one synthetic prompt, model use and cleanup. Use the
  developer's existing account and a private `--standalone` server. Review inherited global and
  ancestor configuration first. Stop before launch if it would load an unexpected integration,
  expose private context or redirect the client to another service.
- **Observe the connection.** The developer starts and closes the client. The
  [helper](../../tests/verification/opencode/terminal.ts) only prepares the generated loader,
  read-only link and synthetic documents. Allow 15 minutes including shutdown. Check the new
  registration, then inspect the actual `search_docs` and `read_doc` results in that session. A
  model answer, `/mcps` entry or independent probe alone is insufficient. Stop on a wrong binding,
  unexpected access or another tool.
- **Recover on every outcome.** Confirm closure of the private host and Lore process before
  releasing the helper's inventory. If uncertain, retain the tree for private review. Record only
  build, discovery, search, read, closure and cleanup outcomes. A timeout bounds the helper's wait,
  not the client. A host crash can still leave an unidentified child.

The developer trusts the installed client with its normal account access, storage and model
connection. This check does not establish OS confinement, the negotiated protocol revision,
cross-repository access controls or discovery from the global plugin directory.

## Decide what the evidence supports

The following criteria govern verified support. Verify the first OpenCode workflow before returning
to Codex CLI and Antigravity. Defer Claude Code, Cursor and VS Code until after the personal MVP. A
blocked candidate stays at its last demonstrated level. Record the missing proof before moving on.
Apply [proposed ADR 0010](../decisions/0010-client-integrations.md) to each candidate: identify the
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
publication and cleanup consent. The [CLI](../../src/cli/client.ts) requires explicit experimental
opt-in to install while support is in preview. The following requirements apply to live extensions
of that harness for installation verification. A reviewed execution boundary, exact build selection
and separate authorization are prerequisites for Phase 6I. Evaluate a native run on the existing
macOS account using isolated temporary state. A different `HOME` alone cannot establish isolation.
If the client can reach existing services or user settings, keep live verification blocked.

The [MVP 3A preflight](../guides/verify-opencode.md#check-the-native-boundary) tests a restricted
Node process against disposable settings and a loopback service. Its native execution requires
separate authorization. Record its outcome independently of client verification. Before a live run,
review all additional permissions needed for client storage, local IPC, SDK discovery and MCP
children. Prove isolation and recovery again with those permissions. A private server alone does not
isolate storage or prevent access to other services.

For OpenCode, apply the [private server isolation plan](opencode-isolation.md) before extending the
harness. Keep synthetic, native Node and actual client evidence separate. The existing harness and
installer exercise only the [global plugin preview](opencode-isolation.md#global-plugin-preview).

- Keep the live entrypoint out of ordinary tests, CI and the public CLI. Require explicit opt-in for
  the authorized client build. Refuse arbitrary target homes, registries and service endpoints.
- Allocate a fresh private root. Create synthetic projects, a registry and client state within it.
  Validate canonical paths, ownership and separation before each change. Start with an allowlisted
  environment. Prove that client discovery, storage and child processes stay isolated, including
  configuration inherited from ancestors. Stop if the host cannot enforce this.
- For the global preview, use the [installer](../../src/clients/opencode/installation.ts) only
  against that generated registry. Require a successful preview and consent covering publication and
  cleanup. Never hand-write a loader or receipt, substitute the SDK during a live run or change the
  support constant for testing.
- Set finite startup, scenario, shutdown and overall deadlines, child counts and output byte limits
  before launch. Track owned processes and files. On timeout, cancellation or overflow, stop the
  exercise and use a bounded recovery path. Preserve uncertain state for private review.
- Before live use, test refusal of missing opt-in, unsafe paths, inherited service connections and
  ownership changes. Simulate child failures, excess output, timeouts and interruption. Verify
  repeatable cleanup and refusal of `--apply` alone using synthetic fixtures.

## First OpenCode read

**MVP 3K · Automated verification only, no-go on the reviewed build.** The
[source review](../../packages/docs-public/reference/client-compatibility.md#mvp-3k-first-read-feasibility)
leaves [three prerequisites](opencode-isolation.md#global-plugin-preview) unresolved. No live
entrypoint exists. Once those prerequisites are met, review the exact commands, limits and recovery
steps against the [live runbook](../guides/verify-opencode.md#plan-a-live-run). Native trials, live
execution and temporary publication and restoration require separate authorization.

**Proposed trial:** one private OpenCode host, one read-only Lore child, two fresh local
conversations and two tool calls. Use the [disposable harness](#disposable-harness-requirements).
Use a separately reviewed, test-only `http.request` hook for both conversations. Keep outbound
traffic denied. Match only the expected session, model and primary request. Stop on a retry, extra
process, unexpected request or missed deadline. Never switch to an external provider or the
workstation service.

1. Establish the [baseline](../guides/verify-opencode.md#establish-the-baseline) with a fresh
   database, isolated settings and the existing
   [fixtures](../../tests/verification/opencode/fixtures.ts). Preview and publish the owned loader
   only in that disposable configuration. Confirm real SDK loading and the effective launch. Stop on
   any unexpected registration or service connection.
2. In Atlas, verify the real session creation event, the negotiated revision, read-only instructions
   and five direct Lore tools before the first call. With Atlas active, open its unlinked nested
   checkout. Check both the registration list and the first model request there. Require no Lore
   registration, instructions, schemas or results. End that turn without calling a tool.
3. In Atlas, script three model responses. Select the verified activation's direct tools from the
   request. Return one tool call per response, then a final response without tools. Never supply
   document content or synthesize a tool result.
   - Request `search_docs` with `{"query":"common.md"}`. Require exactly one result at `common.md`.
   - Request `read_doc` with `{"path":"common.md"}`. Check the tool result stored in Atlas against
     the fixture's sentinel, independently of the model's final text.
   - For both calls, observe the original and generated permission checks and match their session,
     agent, message and call IDs. Reject a missing check, wrong project or unexpected tool.
4. On success or failure, follow
   [restoration and closure](../guides/verify-opencode.md#restore-and-check-closure). Verify unload,
   process exits, unchanged documents and settings, removal of the owned pair and preservation of
   the unrelated registration. Preserve uncertain state and mark recovery failed if ownership or
   exit cannot be confirmed.

Even a pass leaves the preview at level 4. Record only the scenarios observed. The
[remaining checks](../guides/verify-opencode.md#exercise-routing-and-access) include concurrent
projects, direct mutation denial, reconnects and rollback. Ordinary shared-service startup needs its
own isolated exercise.

For fresh setup with a warm cache, retire Atlas, relink its checkout to Meridian and reopen the
**same path** with the same disposable database. Inspect the first prompt before a delayed or failed
connection and after reconnection. No Atlas schema, instruction, history or late reply may appear.
Repeat with the link removed. Keep cross-project moves, forks and resumes in the
[post-MVP review](roadmap.md#live-project-switching).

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
