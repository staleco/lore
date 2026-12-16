# Implementation roadmap

**Current milestone: [personal MVP 2](personal-mvp.md) — project onboarding (unreleased).** The
[CLI](../reference/cli.md#registry-commands) registers a policy and links multiple checkouts in one
update. Developers can [search and read](../reference/cli.md#document-commands) directly from linked
checkouts. Automatic integration is paused for all three daily clients. This sequence builds on
Phase 6H. The version targets below describe the longer release plan. No milestone automatically
switches a client.

## Delivery sequence

| Phase | Target                        | Work and exit criteria                                                                                                                                                                                                   |
| ----- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0     | Foundation                    | Independent guidance, decisions, standards, tooling and boundary checks. Verify a frozen install and `pnpm check` with only Lore present.                                                                                |
| 1     | 0.1.0 · Document engine       | Adapt discovery, frontmatter, decision helpers, queries, mutations, filesystem checks and explicit policy loading. Demonstrate allowed and denied operations on two synthetic projects.                                  |
| 2     | 0.2.0 · MCP                   | Add Lore's stdio entrypoint and verify the [compatibility contract](../reference/mcp-compatibility.md) in both modes. Test simultaneous explicit bindings, identity and startup from unrelated directories.              |
| 3     | 0.3.0 · Diagnostics           | Implement `lore version`, `lore status`, `lore status --platform opencode` and `lore doctor`. Explain missing registrations, launch failures, timeouts, unavailable evidence and version discrepancies.                  |
| 4     | 0.4.0 · Registry              | Support `lore init`, `lore project add/list/show`, `lore link`, `lore unlink` and `lore status --project <id>`. Exercise missing directories, duplicate mappings and interrupted updates. Unlink removes only a mapping. |
| 5     | 0.5.0 · Selection             | Verify [workspace selection](../architecture/configuration.md) across nested paths, worktrees and aliases. Demonstrate no disclosure or cross-project effects for missing, conflicting or ambiguous bindings.            |
| 6     | 0.6.0 · Clients               | Introduce `lore install <platform>` only for verified clients. Require developer approval, idempotent changes, preservation of unrelated configuration and tested restore steps.                                         |
| 7     | 0.7–0.9 · Stabilization       | Collect adopter results, measure performance, exercise upgrades and recovery, and complete a client compatibility matrix. Use Lore's own docs as another project once safe.                                              |
| 8     | 1.0.0 · Independent operation | Document stable CLI, registry and MCP contracts. Obtain acceptance from two projects with different policies. Demonstrate upgrading or restoring one without disrupting the other.                                       |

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
[readiness levels](../reference/client-compatibility.md#readiness-levels), remaining evidence and a
verification procedure. Phase 6H adds a
[disposable harness](../guides/verify-opencode.md#run-the-synthetic-check) with synthetic checks for
isolation, failure handling and cleanup. The [personal MVP](personal-mvp.md) prioritizes the three
daily clients. Apply these steps within that sequence:

- **6I preparation (MVP 3A) — complete.** The
  [restricted Node preflight](../reference/client-compatibility.md#mvp-3a-node-preflight) passed on
  Intel macOS with both experimental options. This verifies only the tested operations.
- **6I preparation (MVP 3B.1–3B.3) — complete for Node.** The
  [private Node service](../reference/client-compatibility.md#mvp-3b3-private-node-service) passed
  normal shutdown and forced host loss after the detached worker identified itself.
- **6I preparation (MVP 3B.3a–3B.3b) — controlled rerun passed.** The
  [rerun](../reference/client-compatibility.md#mvp-3b3b-shutdown-diagnostics) passed after
  independent worker identification. Investigation of the
  [first shutdown failure](../reference/client-compatibility.md#deferred-investigation-unconfirmed-shutdown)
  is deferred. Recovery from a
  [crash before identification](opencode-isolation.md#stop-before-live-execution) remains required.
- **6I preparation (MVP 3B.3c) — passed for Node.** The
  [listener trial](../reference/client-compatibility.md#mvp-3b3c-listener-ownership) verified the
  host's listener and accepted connection before sending the disposable challenge.
- **6I preparation (MVP 3B.3d) — passed for Node.** The
  [storage trial](../reference/client-compatibility.md#mvp-3b3d-private-storage) verified protected
  paths and seven synthetic files before cleanup.
- **6I preparation (MVP 3B.3e) — native trial failed.** The
  [checkout trial](../reference/client-compatibility.md#mvp-3b3e-checkout-access) stopped before
  workspace verification. Closure passed and cleanup did not run.
- **6I preparation (MVP 3B.3f) — native rerun failed.** The
  [checkout diagnostics](../reference/client-compatibility.md#mvp-3b3f-checkout-diagnostics)
  identified `EPERM` from `uv_cwd` before the adapter import.
- **6I preparation (MVP 3B.3g) — passed for Node.** The adapter checks passed with a
  [dedicated empty working directory](../reference/client-compatibility.md#mvp-3b3g-empty-working-directory)
  and a literal read grant for that directory.
- **6I preparation (MVP 3B.3h) — passed for Node.** Two concurrent
  [sandboxed MCP sessions](../reference/client-compatibility.md#mvp-3b3h-sandboxed-mcp-sessions)
  returned distinct project data, advertised five read-only tools and rejected both mutations.
- **6I preparation (MVP 3B.3i–3B.3j) — paused at level 4.** The
  [feasibility decision](../reference/client-compatibility.md#mvp-3b3j-pause-live-verification)
  records why the Node trials cannot resolve the remaining
  [client requirements](opencode-isolation.md#live-readiness-review). Move to Codex.
- **6I — Live verification (MVP 3B.4) — blocked.** Qualify the
  [OpenCode candidate](../reference/client-compatibility.md#mvp-3b-live-verification) and meet the
  [live isolation requirements](client-verification.md#disposable-harness-requirements) on the
  existing account before implementing a driver. The
  [OpenCode exercise](../guides/verify-opencode.md#plan-a-live-run) requires separate authorization.
- **6J — Installation decision.** Review the
  [OpenCode gate](../reference/client-compatibility.md#opencode-verification-gate). Defer support if
  binding, isolation or restoration remains unverified. Any change to the public installer needs its
  own review.
- **6K (MVP 4A) — Codex CLI source review complete, level 2.** The
  [review](../reference/client-compatibility.md#mvp-4a-codex-cli-feasibility) identified a possible
  binding for one explicit local invocation. Automatic registration remains unresolved.
- **MVP 4B — synthetic pairing passed, Codex remains at level 2.** The
  [launch preview](../reference/client-compatibility.md#mvp-4b-synthetic-codex-launch-preview) pairs
  `--cd` and `--workspace` for a fresh local invocation with empty settings.
- **MVP 4C — Codex CLI paused at level 2.** The
  [isolation review](../reference/client-compatibility.md#mvp-4c-codex-configuration-isolation)
  found no way to verify the effective launch before disclosure or keep a fixed override scoped to
  the intended checkout during interactive directory changes.
- **MVP 5A — Antigravity review complete, level 2.** The
  [surface review](../reference/client-compatibility.md#mvp-5a-antigravity-feasibility) found no
  verified route on ordinary startup. An editor using the Agent Client Protocol (ACP) could supply a
  workspace and a session-specific MCP launch together.
- **MVP 5B — Antigravity paused at level 2.** The
  [host check](../reference/client-compatibility.md#mvp-5b-antigravity-host-check) identified an
  Intel CLI package but no verified way to keep the folder set and MCP registrations aligned.
- **Direct use — implemented.** The [read-only CLI](personal-mvp.md#what-works-today) resolves one
  explicit workspace per invocation. MVP 6 still requires a verified client. Defer Claude Code,
  Cursor and VS Code integrations until after MVP 6.

## Assisted discovery

**Post-MVP, opt-in.** The MVP uses explicit repository links. Lore already stores the optional
[discovery preference](../reference/registry.md#discovery-preference). In a future release,
`"discovery": "assisted"` could offer to register a project or link an existing one when a trusted,
unlinked checkout contains `docs/`. Require developer confirmation before changing the registry and
a verified binding before reading documents. Declining must leave the checkout inactive.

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
