# Developer documentation

**Repository-only.** Start here to change Lore, review a design or plan a release. For help using
Lore, see the [public documentation](../packages/docs-public/README.md). The
[Astro site](../site/README.md) reads only `packages/docs-public/`. Links from the site to developer
material open the source in the repository.

## Contributor guides

- [GitHub Actions workflows](guides/github-workflows.md)
- [Publish and recover the docs site with Cloudflare](guides/cloudflare.md)
- [OpenCode verification](guides/verify-opencode.md) — synthetic harness only

## Decisions

Architecture decision records live in `decisions/`. Each records design choices, alternatives and
consequences. Acceptance establishes a constraint; it does not mean the feature has shipped. Track
delivery in the [roadmap](plans/roadmap.md).

The [developer policy](../lore.config.json) sets `adr.directory` to `decisions` with four digits and
`"bucketSize": null`, so `next_adr_number` suggests `decisions/<number>-` with
`bucketDirectory: null`.

| Number | Decision                                                                                                     | Status   |
| ------ | ------------------------------------------------------------------------------------------------------------ | -------- |
| 0001   | [Independent, local-first platform](decisions/0001-local-first.md)                                           | Accepted |
| 0002   | [Single package and module boundaries](decisions/0002-modules.md)                                            | Accepted |
| 0003   | [Node.js, native TypeScript and dependencies](decisions/0003-runtime.md)                                     | Accepted |
| 0004   | [Project and developer ownership](decisions/0004-ownership.md)                                               | Accepted |
| 0005   | [Session isolation and filesystem confinement](decisions/0005-isolation.md)                                  | Accepted |
| 0006   | [MCP transport and compatibility](decisions/0006-mcp.md)                                                     | Accepted |
| 0007   | [Independent versioning and local distribution](decisions/0007-releases.md)                                  | Accepted |
| 0008   | [Developer-owned project registry](decisions/0008-project-registry.md)                                       | Accepted |
| 0009   | [Workspace selection](decisions/0009-workspace-selection.md)                                                 | Accepted |
| 0010   | [Client integrations](decisions/0010-client-integrations.md)                                                 | Proposed |
| 0011   | [Supervised OpenCode session](decisions/0011-supervised-opencode.md)                                         | Proposed |
| 0012   | [Open-core licensing under Apache-2.0](decisions/0012-open-core-licensing.md)                                | Accepted |
| 0013   | [Container distribution via GHCR](decisions/0013-container-distribution.md)                                  | Proposed |
| 0014   | [Optional Charm TUI companion via pnpm workspace](decisions/0014-charm-tui-package.md)                       | Accepted |
| 0015   | [Astro documentation site workspace package](decisions/0015-astro-docs-site.md)                              | Accepted |
| 0016   | [Portable read-only developer enablement skills](decisions/0016-developer-enablement-skills.md)              | Accepted |
| 0017   | [Opt-in local learning progress storage](decisions/0017-optional-learning-progress.md)                       | Accepted |
| 0018   | [Opt-in JSON output contract for read-only CLI commands](decisions/0018-cli-json-output.md)                  | Accepted |
| 0019   | [Opt-in JSON output for diagnostic commands (status and doctor)](decisions/0019-diagnostic-json-output.md)   | Accepted |
| 0020   | [macOS distribution through npm](decisions/0020-npm-distribution.md)                                         | Accepted |
| 0021   | [Release-aligned, versioned documentation](decisions/0021-versioned-documentation.md)                        | Accepted |
| 0022   | [Verify the complete site and publish Pages with Release](decisions/0022-release-pages.md)                   | Accepted |
| 0023   | [Restore Pages history from releases and the live site](decisions/0023-pages-history.md)                     | Accepted |
| 0024   | [Publish the first version over unversioned Lore docs](decisions/0024-unversioned-pages.md)                  | Accepted |
| 0025   | [Separate public and developer documentation](decisions/0025-public-and-developer-documentation.md)          | Accepted |
| 0026   | [Separate documentation roots and host the public site on Cloudflare](decisions/0026-documentation-roots.md) | Proposed |
| 0027   | [Publish npm packages through Release](decisions/0027-release-npm.md)                                        | Proposed |
| 0028   | [Opt-out product telemetry](decisions/0028-product-telemetry.md)                                             | Proposed |
| 0029   | [Resolve the npm publication method before confirmation](decisions/0029-automatic-npm-publication.md)        | Proposed |

### Recording a decision

Use the next unused four-digit number in Lore's sequence, followed by a short kebab-case slug. Keep
the number quoted in YAML, add a title, ISO date and status, and link the record here. Explain the
problem, choice, alternatives and consequences. Include a verification criterion when possible.

Start as `proposed`. A maintainer can accept or reject the proposal. For a later reversal, write a
new decision, mark the prior record `superseded` and link both directions. Preserve the original
rationale and never reuse a number.

## System Design Records

A [System Design Record (SDR)](what-is-sdr.md) explains how one operation works, what it costs and
which evidence supports the design. Browse the [system index](systems/README.md#system-index) or
follow the [recording conventions](systems/README.md#record-a-design) with the
[SDR template](systems/0000-template.md). SDRs use their own four-digit sequence in `systems/`.
`next_adr_number` applies only to `decisions/`.

## Engineering

- [Engineering standards](engineering/standards.md)
- [Testing strategy](engineering/testing.md)
- [Performance baselines](engineering/performance.md)
- [Contributing](../CONTRIBUTING.md)

## Plans and roadmap

| Question                                           | Read                                                                                                       |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| When can I install Lore from npm?                  | [macOS package and verification plan](plans/npm-distribution.md)                                           |
| How is client readiness assessed?                  | [Verification plan and evidence record](plans/client-verification.md)                                      |
| What blocks automated verification?                | [OpenCode isolation on Intel macOS](plans/opencode-isolation.md)                                           |
| What is the personal MVP?                          | [Personal workflow and acceptance criteria](plans/personal-mvp.md)                                         |
| What skills could Lore offer?                      | [Onboarding, learning and code review plan](plans/developer-enablement.md)                                 |
| How does the Charm TUI work internally?            | [Charm TUI and terminal design plan](plans/charm-tui.md)                                                   |
| What comes next?                                   | [Roadmap](plans/roadmap.md) and [changelog](../CHANGELOG.md)                                               |
| What evidence is needed for stabilization and 1.0? | [Stabilization and 1.0 readiness](plans/stabilization.md)                                                  |
| How are docs snapshots retained and published?     | [Versioned documentation](plans/versioned-documentation.md) and [Cloudflare runbook](guides/cloudflare.md) |
| How would we set up GitHub Enterprise?             | [Setup checklist](enterprise-github-checklist.md) — deferred, not scheduled                                |

## Maintaining the split

- Put user-facing setup, contracts and architecture in `packages/docs-public/`. Link new pages from
  the [public index](../packages/docs-public/README.md). Preview them with `pnpm run docs:dev`.
- Put decisions, system designs, engineering practice, contributor guides and plans under `docs/`.
  Link SDRs from the system index and other developer material here.
- Each policy binds one root. Use `lore.config.json` for `docs/` and
  [lore.public.config.json](../lore.public.config.json) for `packages/docs-public/`. Existing
  registrations using `lore.config.json` now see developer docs only. Restart bound sessions to pick
  up the new categories.
- Use relative Markdown links so the same file works in an editor, through Lore and on the site.
- When moving a page, update the public index, this index,
  `.codex/content/INFORMATION_ARCHITECTURE.md` and any affected ADR links. Keep decision numbers
  stable.
- Never publish credentials, developer registrations or private tool responses in either tree.
