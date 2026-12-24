# Implementation roadmap

**Current milestone: [personal MVP 2](personal-mvp.md) — project onboarding (local pre-1.0).** The
[CLI](../../packages/docs-public/reference/cli.md#registry-commands) registers a policy and links
multiple checkouts in one update. Developers can
[search and read](../../packages/docs-public/reference/cli.md#document-commands) directly from
linked checkouts. The [OpenCode plugin](#opencode-first) has passed single-project, concurrent read,
second-checkout/fresh-restart, dual-consent write/edit and live restoration checks (MVP 3N, 6A and
6B); remaining Level 5 live isolation items (in-flight closure cutoff, host history isolation and
stronger OS sandboxing) remain [delayed until upgraded hardware](#after-a-mac-upgrade). The version
targets below describe the longer release plan. No milestone automatically switches a client.

## Delivery sequence

| Phase | Target                        | Work and exit criteria                                                                                                                                                                                                                                                                                                                            |
| ----- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Foundation                    | Independent guidance, decisions, standards, tooling and boundary checks. Verify a frozen install and `pnpm check` with only Lore present.                                                                                                                                                                                                         |
| 1     | 0.1.0 · Document engine       | Adapt discovery, frontmatter, decision helpers, queries, mutations, filesystem checks and explicit policy loading. Demonstrate allowed and denied operations on two synthetic projects.                                                                                                                                                           |
| 2     | 0.2.0 · MCP                   | Add Lore's stdio entrypoint and verify the [compatibility contract](../../packages/docs-public/reference/mcp-compatibility.md) in both modes. Test simultaneous explicit bindings, identity and startup from unrelated directories.                                                                                                               |
| 3     | 0.3.0 · Diagnostics           | Implement `lore version`, `lore status`, `lore status --platform opencode` and `lore doctor`. Explain missing registrations, launch failures, timeouts, unavailable evidence and version discrepancies.                                                                                                                                           |
| 4     | 0.4.0 · Registry              | Support `lore init`, `lore project add/list/show`, `lore link`, `lore unlink` and `lore status --project <id>`. Exercise missing directories, duplicate mappings and interrupted updates. Unlink removes only a mapping.                                                                                                                          |
| 5     | 0.5.0 · Selection             | Verify [workspace selection](../../packages/docs-public/architecture/configuration.md) across nested paths, worktrees and aliases. Demonstrate no disclosure or cross-project effects for missing, conflicting or ambiguous bindings.                                                                                                             |
| 6     | 0.6.0 · Clients               | Require verification for non-experimental installation. Require developer approval, idempotent changes, preservation of unrelated configuration and tested restore steps.                                                                                                                                                                         |
| 7     | 0.7–0.9 · Stabilization       | Collect adopter results, [measure performance](../engineering/performance.md), exercise upgrades and recovery ([stabilization suite](../../tests/compatibility/stabilization.test.ts)), and complete a client compatibility matrix. Use Lore's own docs as another project once safe. See the [stabilization readiness ledger](stabilization.md). |
| 8     | 1.0.0 · Independent operation | Document stable CLI, registry and MCP contracts ([contract freeze suite](../../tests/compatibility/contractFreeze.test.ts)). Obtain acceptance from two projects with different policies. Demonstrate upgrading or restoring one without disrupting the other. See the [stabilization readiness ledger](stabilization.md).                        |

**Readiness status:** local evidence for Phase 7/8 lives in the
[stabilization readiness ledger](stabilization.md). Real-project acceptance, verified clients,
adopter pilot results and distribution decisions remain outstanding; the ledger is preparation, not
a 1.0 readiness claim.

## Optional product analytics

**Implemented locally under [proposed ADR 0028](../decisions/0028-product-telemetry.md).** The CLI,
TUI launcher and MCP server support
[opt-out product analytics](../../packages/docs-public/reference/cli.md#optional-product-analytics).
Telemetry defaults to on when a valid token is available. Developers can
[check or save their preference](../../packages/docs-public/guides/telemetry.md) before onboarding
with `lore telemetry status`, `lore telemetry disable` and `lore telemetry enable`.

**[Live ingestion verified](../engineering/testing.md#verify-live-ingestion) on 2026-12-23** from
the source checkout at `380cee5` on macOS with Node.js 24.20.0. PostHog recorded four events from
two synthetic operations: CLI `skill show review` and a read-only MCP session calling `read_doc`.
Each process used a separate random ID. Neither `POSTHOG_TELEMETRY=0` nor `DO_NOT_TRACK=1` allowed
any requests. No input markers or geographic enrichment appeared, but PostHog stored the source IP
on all four events.

**IP discarding verified on 2026-12-23.** After enabling `anonymize_ips` on Lore's PostHog project,
we sent 14 synthetic events covering all eight event types directly to the batch endpoint. None of
the new events contained an IP address or geographic enrichment. The four earlier events still
contained IP addresses. This check used a simulated TUI runner.

**[Installed commands and TUI](../engineering/testing.md#verify-packaged-commands-and-the-tui)
(2026-12-23):** On Intel macOS, the
[local npm candidate](npm-distribution.md#3-verify-the-installed-artifact) used its bundled token.
The checkout's rebuilt Go browser opened a synthetic document and exited cleanly with its read-only
MCP server. Each opt-out prevented all telemetry requests from the CLI, MCP server and TUI.

With collection enabled, PostHog stored all ten events under four random IDs: two events each from
the installed CLI, installed MCP server and TUI launcher, plus four from the browser's MCP server
(`lore-tui` session, `describe_docs`, `list_docs` and `read_doc`). No event contained an IP address,
geographic enrichment or synthetic input markers.

The Overview, Onboarding, MCP, Engagement and Reliability dashboards use a rolling 30-day window.
All 20 tiles returned results for the synthetic data. These counts include verification traffic and
cannot identify unique developers or measure retention.

## Project setup and macOS distribution

**Implemented locally:**
[lore init](../../packages/docs-public/reference/cli.md#project-initialization) prepares a project
policy, default documentation directory and private registry. Use `lore init --registry-only` for
scripts that only need developer storage. Registration and linking remain explicit.

**Verified locally:** The standalone CLI and MCP package from
[ADR 0020](../decisions/0020-npm-distribution.md) passed
[isolated installation](npm-distribution.md#3-verify-the-installed-artifact) on Intel macOS with
`pnpm smoke:npm`. Require the same evidence on Apple Silicon before adding it. Windows and Linux
support wait for device testing. [Release](../../.github/workflows/release.yml) verifies the bumped
package and dispatches npm from its tag. Hosted verification and staging succeeded for the withdrawn
`0.1.0`; replacement delivery targets `0.1.1` after the
[withdrawal prerequisites](../guides/github-workflows.md#after-an-npm-withdrawal) are met. Public
installation of the replacement and subsequent trusted publication remain outstanding. Public
distribution requires a separate release decision under [ADR 0007](../decisions/0007-releases.md).

## Release-aligned documentation

[ADR 0021](../decisions/0021-versioned-documentation.md) ties documentation to Lore releases. The
[delivery plan](versioned-documentation.md) now covers version-aware builds,
[local snapshot assembly](../../site/README.md#retain-and-assemble-local-snapshots) and
[version selection](../../site/README.md#switch-versions). Release assets, provenance checks and
automatic [Cloudflare publication](../guides/cloudflare.md) after a reviewed release are implemented
locally. [ADR 0022](../decisions/0022-release-pages.md) defines the release approval and checks.

**Implemented locally:** Astro reads [public Markdown](../../packages/docs-public/README.md) from
`packages/docs-public/`. [Developer docs](../README.md) stay in `docs/` without a website.
[ADR 0026](../decisions/0026-documentation-roots.md) targets `https://lore.staleco.com/docs` for the
public library. The `lore-docs` Worker and custom domain currently serve a placeholder after the
withdrawn `v0.1.0` deployment failure. **Pending live verification:** follow the
[Cloudflare migration plan](versioned-documentation.md#6-move-the-public-site-to-cloudflare) for
`v0.1.1` to verify automatic deployment, live pages and permanent snapshots before considering
GitHub Pages retirement.

## Extraction and diagnostics

Adapt reusable behavior in small steps, starting with the engine. Keep project-specific defaults,
manifests, policy files, private content and release rules in the owning repository. Use the same
synthetic cases for optional local comparisons. Maintain new capabilities in Lore and coordinate
relevant correctness fixes until migration is complete.

Diagnostics use explicit bindings for probes. Report installation, registration, successful
read-only probe and client-confirmed connection as separate facts. Use **unknown** when evidence is
unavailable. Report the actual server version and access mode when verified. Never infer project
authority from a label, version or probe.

## Client verification sequence

Phases 6A–6F completed initial evaluation of OpenCode, Codex, Claude Code, Antigravity, Cursor and
VS Code in that order. Phase 6G records
[readiness levels](../../packages/docs-public/reference/client-compatibility.md#readiness-levels),
remaining evidence and a verification procedure. Phase 6H adds a
[disposable harness](../guides/verify-opencode.md#run-the-synthetic-check) with synthetic checks for
isolation, failure handling and cleanup.

### OpenCode first

**MVP 6B · Second checkout, fresh restart, dual-consent writes and live restoration observed.** On
Intel macOS `12.7.6` (`opencode v2.5.1`, Node.js `24.20.0`, Lore `9e349a4`), linking a second
independent synthetic checkout to Atlas passed all three read-only CLI probes, discovered distinct
`lore_` servers with distinct `--read-only --expect-binding` processes and **no `/reload`**,
returned distinct `decisions/0004-ownership.md` documents across a full exit and fresh restart,
verified dual-consent `write_doc`/`edit_doc` vs default read-only denial (including the standalone
`dualConsentWrite.ts --synthetic` runner), and passed reversible `lore restore opencode --apply`
with both Lore processes exiting cleanly (`NONE`) and no `lore_` server remaining in `/mcps`. See
the
[observed results](../../packages/docs-public/reference/client-compatibility.md#mvp-6b-second-checkout-restart-writes-and-restoration).
Support stays at **level 4 (experimental)** while remaining Level 5 / post-upgrade items (in-flight
pending-call cutoff, host-enforced history isolation and stronger OS sandboxing) stay under
[After a Mac upgrade](#after-a-mac-upgrade).

**MVP 6A · Concurrent reads observed.** Two ordinary `opencode` (`v2.5.1`) terminals discovered
distinct Lore servers without `/reload`, returned distinct `decisions/0004-ownership.md` documents
for Lore and synthetic Atlas, and preserved Lore's binding on a repeat read. See the
[observed results](../../packages/docs-public/reference/client-compatibility.md#mvp-6a-concurrent-reads).
Support remains at level 4 until the [upgraded-hardware live checks](#after-a-mac-upgrade) pass.

**MVP 3N · First global read observed.** Lore was initially missing from `/mcps` after linking. The
developer used `/reload`, then confirmed
[search and read in the Lore checkout](../../packages/docs-public/reference/client-compatibility.md#mvp-3n-experimental-global-installation).
Keep support at level 4. The
[synthetic exercise and restoration](client-verification.md#global-terminal-check) remain
outstanding. Revisit [automatic refresh](#live-project-switching) after MVP 6.

**MVP 3M · Local plugin check deferred until after MVP 6.** The
[standalone helper](../../packages/docs-public/guides/opencode-adapter.md#try-a-standalone-conversation)
exercises a temporary ancestor plugin. It cannot demonstrate global discovery or shared-service
behavior.

**MVP 3L · Manual CLI rehearsal available.** Use the
[disposable walkthrough](../../packages/docs-public/guides/manual-opencode.md) to check two projects
and two denied locations. OpenCode shell mode would run those same commands manually. It remains
unverified and requires separate authorization. Neither route exercises the global plugin or
advances it beyond level 4.

**MVP 3K · Automated first read designed, live driver blocked.** The
[source review](../../packages/docs-public/reference/client-compatibility.md#mvp-3k-first-read-feasibility)
found that macOS can identify a known child's original parent. It cannot tell the current harness
which child to check after an early host exit. Even one launch needs separate permissions and
observable MCP negotiation. Keep the [trial design](client-verification.md#first-opencode-read) for
a candidate that supplies that evidence. Defer a private macOS helper and further polling
experiments. Use the [read-only CLI](../../packages/docs-public/reference/cli.md#document-commands)
in linked checkouts meanwhile.

**MVP 3J · Scope the personal MVP to fresh conversations.** Verify automatic selection in
independent local sessions, including two projects open at once. Keep the global plugin at level 4.
Follow the [MVP decision rule](personal-mvp.md#scope-and-limitations) for new limitations. Defer
[moving a conversation between projects](#live-project-switching).

**MVP 3I · Session-owned MCP evaluated, level 1.** The
[open upstream proposal](../../packages/docs-public/reference/client-compatibility.md#mvp-3i-session-owned-mcp)
narrows tool visibility but does not prevent history transfer. Do not build against the branch.
Revisit when a released host can isolate history and pending replies and the stock terminal can
establish a verified attachment before the first prompt. Apply the
[acceptance cases](opencode-isolation.md#acceptance-cases-for-a-released-candidate) before
considering support. A merge alone is insufficient.

**MVP 3H · Session isolation assessed. Global plugin remains at level 4.** The
[startup assertion](opencode-isolation.md#fixed-workspace-bindings) protects reconnects. Fresh names
and
[call guards](../../packages/docs-public/reference/client-compatibility.md#mvp-3h-session-isolation)
limit stale calls and pending replies in the preview. OpenCode 2.5.1 can still move history between
projects. This ruled out the original scope. See the
[narrower target](opencode-isolation.md#personal-use).

The
[ordinary startup review](../../packages/docs-public/reference/client-compatibility.md#mvp-3e-ordinary-startup)
identified stale metadata after relinking as a risk. The
[cache review](../../packages/docs-public/reference/client-compatibility.md#mvp-3f-cache-identity)
found a way to separate saved listings on fresh setup, but OpenCode can reconnect without repeating
setup.

Hold [MVP 3F.1](opencode-isolation.md#cache-identity) until there is a way to end the old
registration and prevent its tools, history and pending replies from crossing a binding change.
Changing a cache key alone cannot provide that guarantee.

The
[MVP 3C.1 guard tests](../../packages/docs-public/reference/client-compatibility.md#mvp-3c1-session-revocation)
blocked stale calls and withheld pending replies. Pause the
[supervised session](opencode-isolation.md#supervised-session) until there is evidence that OpenCode
can prevent session moves and a way to verify an exclusive private channel under the sandbox. The
[MVP 3D SDK review](opencode-isolation.md#embedded-sdk) ruled out embedding OpenCode 2.5.1.

Revisit live OpenCode verification under [After a Mac upgrade](#after-a-mac-upgrade) before
promoting OpenCode beyond level 4 or resuming live Codex/Antigravity installation work. A read-only
trial is an intermediate step; daily verified support still requires separately authorized synthetic
writes and demonstrated rollback.

### Investigation history and outstanding gates

- **6I preparation (MVP 3A) — complete.** The
  [restricted Node preflight](../../packages/docs-public/reference/client-compatibility.md#mvp-3a-node-preflight)
  passed on Intel macOS with both experimental options. This verifies only the tested operations.
- **6I preparation (MVP 3B.1–3B.3) — complete for Node.** The
  [private Node service](../../packages/docs-public/reference/client-compatibility.md#mvp-3b3-private-node-service)
  passed normal shutdown and forced host loss after the detached worker identified itself.
- **6I preparation (MVP 3B.3a–3B.3b) — controlled rerun passed.** The
  [rerun](../../packages/docs-public/reference/client-compatibility.md#mvp-3b3b-shutdown-diagnostics)
  passed after independent worker identification. Investigation of the
  [first shutdown failure](../../packages/docs-public/reference/client-compatibility.md#deferred-investigation-unconfirmed-shutdown)
  is deferred. Recovery from a
  [crash before identification](opencode-isolation.md#stop-before-live-execution) remains required.
- **6I preparation (MVP 3B.3c) — passed for Node.** The
  [listener trial](../../packages/docs-public/reference/client-compatibility.md#mvp-3b3c-listener-ownership)
  verified the host's listener and accepted connection before sending the disposable challenge.
- **6I preparation (MVP 3B.3d) — passed for Node.** The
  [storage trial](../../packages/docs-public/reference/client-compatibility.md#mvp-3b3d-private-storage)
  verified protected paths and seven synthetic files before cleanup.
- **6I preparation (MVP 3B.3e) — native trial failed.** The
  [checkout trial](../../packages/docs-public/reference/client-compatibility.md#mvp-3b3e-checkout-access)
  stopped before workspace verification. Closure passed and cleanup did not run.
- **6I preparation (MVP 3B.3f) — native rerun failed.** The
  [checkout diagnostics](../../packages/docs-public/reference/client-compatibility.md#mvp-3b3f-checkout-diagnostics)
  identified `EPERM` from `uv_cwd` before the adapter import.
- **6I preparation (MVP 3B.3g) — passed for Node.** The adapter checks passed with a
  [dedicated empty working directory](../../packages/docs-public/reference/client-compatibility.md#mvp-3b3g-empty-working-directory)
  and a literal read grant for that directory.
- **6I preparation (MVP 3B.3h) — passed for Node.** Two concurrent
  [sandboxed MCP sessions](../../packages/docs-public/reference/client-compatibility.md#mvp-3b3h-sandboxed-mcp-sessions)
  returned distinct project data, advertised five read-only tools and rejected both mutations.
- **6I preparation (MVP 3B.3i–3B.3j) — paused at level 4.** The
  [feasibility decision](../../packages/docs-public/reference/client-compatibility.md#mvp-3b3j-pause-live-verification)
  records why the Node trials cannot resolve the remaining
  [client requirements](opencode-isolation.md#live-readiness-review). The review moved to Codex.
- **6I — Live verification (MVP 3B.4) — blocked.** Qualify the
  [OpenCode candidate](../../packages/docs-public/reference/client-compatibility.md#mvp-3b-live-verification)
  and meet the [live isolation requirements](client-verification.md#disposable-harness-requirements)
  on the existing account before implementing a driver. The
  [OpenCode exercise](../guides/verify-opencode.md#plan-a-live-run) requires separate authorization.
- **6J — Installation decision.** Review the
  [OpenCode gate](../../packages/docs-public/reference/client-compatibility.md#opencode-verification-gate).
  Defer support if binding, isolation or restoration remains unverified. Any change to the public
  installer needs its own review.
- **6K (MVP 4A) — Codex CLI source review complete, level 2.** The
  [review](../../packages/docs-public/reference/client-compatibility.md#mvp-4a-codex-cli-feasibility)
  identified a possible binding for one explicit local invocation. Automatic registration remains
  unresolved.
- **MVP 4B — synthetic pairing passed, Codex remains at level 2.** The
  [launch preview](../../packages/docs-public/reference/client-compatibility.md#mvp-4b-synthetic-codex-launch-preview)
  pairs `--cd` and `--workspace` for a fresh local invocation with empty settings.
- **MVP 4C — Codex CLI paused at level 2.** The
  [isolation review](../../packages/docs-public/reference/client-compatibility.md#mvp-4c-codex-configuration-isolation)
  found no way to verify the effective launch before disclosure or keep a fixed override scoped to
  the intended checkout during interactive directory changes.
- **MVP 5A — Antigravity review complete, level 2.** The
  [surface review](../../packages/docs-public/reference/client-compatibility.md#mvp-5a-antigravity-feasibility)
  found no verified route on ordinary startup. An editor using the Agent Client Protocol (ACP) could
  supply a workspace and a session-specific MCP launch together.
- **MVP 5B — Antigravity paused at level 2.** The
  [host check](../../packages/docs-public/reference/client-compatibility.md#mvp-5b-antigravity-host-check)
  identified an Intel CLI package but no verified way to keep the folder set and MCP registrations
  aligned.
- **Direct use — implemented.** The [read-only CLI](personal-mvp.md#what-works-today) resolves one
  explicit workspace per invocation. MVP 6 still requires a verified client. Defer Claude Code,
  Cursor and VS Code integrations until after MVP 6.

## Repository access and sandboxing

**Review after MVP 6.** Keep verified bindings, existing denials, confined reads and explicit write
consent. Defer comprehensive client checks across unlinked, nested, ambiguous and relinked
repositories. A known wrong-project result or unexpected access still stops the affected workflow.
Revisit separate child permissions, automated crash recovery and the broader isolation matrix for
verified support. The personal check trusts the developer's client and cannot certify those
properties.

## Live project switching

**Review after MVP 6.** Moving, forking or resuming a conversation across projects can carry old
messages and instructions. Follow the
[fresh conversation workflow](../../packages/docs-public/guides/opencode-adapter.md#keep-projects-separate).
Revisit support when the host can prevent transfer or start the destination with empty history and
exclude late replies before its first prompt.

Also defer applying a relink to an active registration and refreshing it automatically. Require
evidence that the host can retire the old connection, tools, metadata and pending work before
exposing the next binding. Until then, use [fresh setup](opencode-isolation.md#what-must-restart).

## After a Mac upgrade

**Delayed until upgraded hardware — do not propose as the next phase until upgraded hardware is
available.** Revisit live OpenCode verification and platform isolation checks on the new OS and
processor. Record the exact client and runtime builds first. An upgrade alone does not resolve
OpenCode's session or catalog behavior.

- **Remaining live OpenCode Level 5 / post-upgrade checks (separate authorization required):**
  - **Observed in MVP 6B (2026-12-19, level 4):** second synthetic checkout + fresh restart without
    `/reload`, OpenCode `--read-only --expect-binding` launches, dual-consent `write_doc`/`edit_doc`
    vs default read-only denial (including `dualConsentWrite.ts --synthetic`), post-restore process
    exit (`NONE`) and idempotent `lore restore opencode --apply` preserving baseline settings.
  - **Still outstanding:** in-flight pending-call cutoff when closing one session while another
    continues (OpenCode's shared service kept a closed terminal's Lore child alive until full
    teardown/restore), host-enforced cross-project history isolation on moves/forks and recorded SDK
    build evidence before promoting OpenCode beyond level 4 or considering a separately authorized
    [adopter pilot](#adoption-and-rollback).
- Recheck packaged runtime support and native dependencies beyond the one build under review.
- Evaluate stronger OS restrictions for the host and each MCP child, including narrower inherited
  permissions and storage limits.
- Evaluate native tracking of detached children across host loss and replacement. Extend crash and
  interruption tests across startup, reconnect and shutdown. Keep the
  [unexplained shutdown failure](../../packages/docs-public/reference/client-compatibility.md#deferred-investigation-unconfirmed-shutdown)
  separate from the passing rerun.
- Reassess private listener ownership checks on the new platform if the trial uses a TCP service.

These are follow-up investigations. An automated live driver must isolate workstation state, account
for its processes, verify endpoints it uses and support bounded recovery. If a deferred mechanism is
the only way to meet one of those requirements, that trial stays blocked.

## Assisted discovery

**CLI and TUI onboarding implemented (local pre-1.0), opt-in.** Workspace selection and MCP sessions
still require explicit repository links. Opt in with `lore discovery set assisted`, then run
`lore discover --workspace PATH` to inspect an unlinked checkout boundary for `lore.config.json` or
`docs/` without scanning Markdown or mutating the registry. Pass `--prompt` in an interactive TTY
for explicit `[y/N]` confirmation before registering read-only or linking; declining leaves the
checkout inactive. Run `lore tui onboard --workspace PATH` to prefill the interactive `Huh` wizard
from the same read-only discovery check while still requiring explicit confirmation. See
[discovery preference](../../packages/docs-public/reference/registry.md#discovery-preference).

## Developer enablement

**Read-only skill CLI, MCP Prompts, TUI view and opt-in local progress implemented (local pre-1.0) ·
[ADR 0016](../decisions/0016-developer-enablement-skills.md) ·
[ADR 0017](../decisions/0017-optional-learning-progress.md).** The
[developer enablement plan](developer-enablement.md) defines guided orientation (`onboard`),
contextual learning (`learn`) and decision-aware code review (`review`). Run `lore skill list` or
`lore skill show <onboard|learn|review>` (optionally passing `--focus TEXT` and `--workspace PATH`
or `--project ID`), call MCP `prompts/list` and `prompts/get` on any bound stdio server, or press
`4` in `lore tui` to retrieve portable read-only prompts with verified `describe()` project context.
Developers who want to resume lessons across sessions can opt in via
`lore skill progress show|record|remove|clear`, storing isolated per-project files under
`$XDG_CONFIG_HOME/lore/progress/<projectId>.json` with zero files created by default.
Client-specific slash-command installation remains deferred.

## Optional Charm TUI package

**Read-only browser implemented (local pre-1.0) · [ADR 0014](../decisions/0014-charm-tui-package.md)
· [Charm TUI plan](charm-tui.md).** The optional Go Charm v2 companion (`packages/lore-tui`,
`@staleco/lore-tui`) runs as a stdio MCP client behind `lore tui`, leaving core confinement, policy
enforcement and zero-dependency Node.js 24 execution inside `@staleco/lore`.

- **Implemented:** `pnpm` workspace package scaffold, binary resolver, read-only stdio MCP client,
  Lore-themed `Bubble Tea` / `Bubbles` / `Lip Gloss` / `Glamour` documentation browser, TTY CLI
  theming, sanitized `Log` `--debug` tracing, `Huh` onboarding/linking wizard (`lore tui onboard`),
  synthetic `VHS`/`Freeze` demo harness (`scripts/demos/`), the `site/src/pages/cli.astro` TUI page
  and Go cross-compilation CI workflow (`.github/workflows/tui.yml`).
- **Next:** Follow the [Charm TUI and terminal design plan](charm-tui.md) — render live `VHS` /
  `Freeze` GIF and SVG assets locally when those tools are installed, evaluate `Crush` as an MCP
  client (after MVP 6), add interactive client preview and consent flows, and publish platform
  `optionalDependencies` once public distribution is decided under
  [ADR 0007](../decisions/0007-releases.md).

## Adoption and rollback

StaleHub is the first planned adopter. Keep its existing server operational as the rollback target
throughout migration. Its maintainers own the private documents, policy and release safeguards.

1. **Authorize one pilot.** Require a tested Lore entrypoint and a verified binding. The maintainer
   selects a client and authorizes its registration change. Preserve the previous command,
   arguments, scope and restrictions locally. Verify the source checkout, branch and a known
   baseline read.
2. **Exercise read-only access.** Check the responding implementation, selected project, mode,
   categories, policy, decision lookup and numbering, and a bounded search. Verify mutation tools
   are absent and unrelated workspaces see no metadata. Test mutations only on disposable fixtures.
3. **Rehearse restoration even on success.** Stop on unexpected authority, access or behavior.
   Disable the pilot, restore the previous registration exactly, reconnect and repeat the baseline
   checks. Review any working tree changes separately; restoration never resets documents.
4. **Review evidence.** Record client, versions, mode, outcome and maintainer decision without
   workstation paths or private data. Require acceptance before daily use. Preserve restrictions and
   repeat for each remaining registration.
5. **Review retirement separately.** Only after all clients move and recovery is demonstrated may
   maintainers propose cleanup in the adopting repository. Preserve project policy and review setup
   instructions, scripts, package boundaries and distribution exclusions together.
