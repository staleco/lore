# Architecture decision records

Lore maintains its own decision history. Acceptance establishes a design constraint; it does not
mean the feature has shipped. Track delivery in the [roadmap](../plans/roadmap.md).

| Number | Decision                                                                                         | Status   |
| ------ | ------------------------------------------------------------------------------------------------ | -------- |
| 0001   | [Independent, local-first platform](0001-local-first.md)                                         | Accepted |
| 0002   | [Single package and module boundaries](0002-modules.md)                                          | Accepted |
| 0003   | [Node.js, native TypeScript and dependencies](0003-runtime.md)                                   | Accepted |
| 0004   | [Project and developer ownership](0004-ownership.md)                                             | Accepted |
| 0005   | [Session isolation and filesystem confinement](0005-isolation.md)                                | Accepted |
| 0006   | [MCP transport and compatibility](0006-mcp.md)                                                   | Accepted |
| 0007   | [Independent versioning and local distribution](0007-releases.md)                                | Accepted |
| 0008   | [Developer-owned project registry](0008-project-registry.md)                                     | Accepted |
| 0009   | [Workspace selection](0009-workspace-selection.md)                                               | Accepted |
| 0010   | [Client integrations](0010-client-integrations.md)                                               | Proposed |
| 0011   | [Supervised OpenCode session](0011-supervised-opencode.md)                                       | Proposed |
| 0012   | [Open-core licensing under Apache-2.0](0012-open-core-licensing.md)                              | Accepted |
| 0013   | [Container distribution via GHCR](0013-container-distribution.md)                                | Proposed |
| 0014   | [Optional Charm TUI companion via pnpm workspace](0014-charm-tui-package.md)                     | Accepted |
| 0015   | [Astro documentation site workspace package](0015-astro-docs-site.md)                            | Accepted |
| 0016   | [Portable read-only developer enablement skills](0016-developer-enablement-skills.md)            | Accepted |
| 0017   | [Opt-in local learning progress storage](0017-optional-learning-progress.md)                     | Accepted |
| 0018   | [Opt-in JSON output contract for read-only CLI commands](0018-cli-json-output.md)                | Accepted |
| 0019   | [Opt-in JSON output for diagnostic commands (status and doctor)](0019-diagnostic-json-output.md) | Accepted |
| 0020   | [macOS distribution through npm](0020-npm-distribution.md)                                       | Accepted |
| 0021   | [Release-aligned, versioned documentation](0021-versioned-documentation.md)                      | Accepted |
| 0022   | [Verify the complete site and publish Pages with Release](0022-release-pages.md)                 | Accepted |
| 0023   | [Restore Pages history from releases and the live site](0023-pages-history.md)                   | Accepted |
| 0024   | [Publish the first version over unversioned Lore docs](0024-unversioned-pages.md)                | Accepted |

## Recording a decision

Use the next unused four-digit number in Lore's sequence, followed by a short kebab-case slug. Keep
the number quoted in YAML, add a title, ISO date and status, and link the record here. Explain the
problem, choice, alternatives and consequences. Include a verification criterion when possible.

Start as `proposed`. A maintainer can accept or reject the proposal. For a later reversal, write a
new decision, mark the prior record `superseded` and link both directions. Preserve the original
rationale and never reuse a number.
