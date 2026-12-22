# Lore documentation

## Start here on macOS

1. [Install the CLI and verify your first read](../README.md#quick-start).
2. [Set up Project 1 and Project 2](guides/manage-projects.md). Give each group of repositories its
   own shared docs. Prefer an editor? [Create the files by hand](guides/registry-design.md) with a
   complete `projects.json` example.
3. [Switch projects or use both at once](guides/workspace-selection.md) from Terminal, the TUI or an
   MCP client.
4. [Connect Lore to your AI assistant](guides/local-mcp-server.md) and verify both projects.
5. [Browse and search](guides/browse-and-read-docs.md) or
   [troubleshoot setup](guides/troubleshooting.md).

## Find a guide or reference

| Question                                           | Read                                                                                          |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| What features exist or are planned?                | [Features map](reference/features.md)                                                         |
| What belongs in each module?                       | [Architecture overview](architecture/overview.md)                                             |
| How do I install or remove the CLI?                | [Per-user setup and recovery](reference/cli.md#cli-setup)                                     |
| How do I initialize a project?                     | [Create a starter policy](reference/cli.md#project-initialization)                            |
| When can I install Lore from npm?                  | [macOS package and verification plan](plans/npm-distribution.md)                              |
| What does each key in `lore.config.json` do?       | [Project policy reference](reference/lore-config.md)                                          |
| How do I check my installation?                    | [CLI reference](reference/cli.md) and [troubleshooting](guides/troubleshooting.md)            |
| How do I browse and read docs in CLI?              | [Browse, search and read docs](guides/browse-and-read-docs.md)                                |
| How do I use the interactive TUI?                  | [Use the interactive Charm TUI](guides/charm-tui.md)                                          |
| Can I try two projects without setup?              | [Disposable CLI walkthrough](guides/manual-opencode.md)                                       |
| What can a probe verify?                           | [Diagnostic evidence](architecture/diagnostics.md)                                            |
| How do I inspect a registration?                   | [OpenCode V2](reference/opencode.md) or [Codex CLI](reference/codex.md)                       |
| How do I check a Claude Code file?                 | [Claude Code registration and connection](reference/claude-code.md)                           |
| How do I check Antigravity settings?               | [Antigravity registration](reference/antigravity.md)                                          |
| How do I check a Cursor file?                      | [Cursor registration](reference/cursor.md)                                                    |
| How do I check a VS Code file?                     | [Portable and editor-managed registrations](reference/vscode.md)                              |
| Which clients can I install?                       | [Client compatibility](reference/client-compatibility.md)                                     |
| How is client readiness assessed?                  | [Verification plan and evidence record](plans/client-verification.md)                         |
| How can I try Lore in OpenCode?                    | [Experimental global installation](guides/opencode-adapter.md)                                |
| What blocks automated verification?                | [OpenCode isolation on Intel macOS](plans/opencode-isolation.md)                              |
| What would a live OpenCode run test?               | [Planned OpenCode verification](guides/verify-opencode.md)                                    |
| How do I preview or restore?                       | [OpenCode adapter](guides/opencode-adapter.md)                                                |
| How does the plugin select a project?              | [Client integrations](architecture/client-integrations.md)                                    |
| How do I link repositories?                        | [Manage projects](guides/manage-projects.md) and [registry format](reference/registry.md)     |
| How does the global registry work?                 | [Understand and edit the registry](guides/registry-design.md)                                 |
| Which project owns a workspace?                    | [Select a workspace](guides/workspace-selection.md)                                           |
| How are mappings protected?                        | [Registry architecture](architecture/registry.md) and [recovery](guides/registry-recovery.md) |
| How do I connect an AI assistant?                  | [MCP setup and first read](guides/local-mcp-server.md)                                        |
| How do I test MCP without a client?                | [Manual protocol walkthrough](guides/local-mcp-server.md#prepare-a-read-only-project)         |
| How does a request reach the engine?               | [MCP server](architecture/mcp-server.md)                                                      |
| How do I use the internal engine?                  | [Document engine](architecture/document-engine.md)                                            |
| Who chooses the project and policy?                | [Configuration and ownership](architecture/configuration.md)                                  |
| When must access be denied?                        | [Security and isolation](architecture/security-and-isolation.md)                              |
| Why did we choose this design?                     | [Architecture decision records](decisions/README.md)                                          |
| How do I change the code?                          | [Contributing](../CONTRIBUTING.md) and [engineering standards](engineering/standards.md)      |
| How do GitHub Actions workflows work?              | [GitHub Actions workflows](guides/github-workflows.md)                                        |
| How do I publish the docs site?                    | [Publish with GitHub Pages](guides/github-pages.md)                                           |
| How do I demonstrate correctness?                  | [Testing](engineering/testing.md) and [performance baselines](engineering/performance.md)     |
| Which methods and tools can I call?                | [MCP compatibility contract](reference/mcp-compatibility.md)                                  |
| What is the personal MVP?                          | [Personal workflow and acceptance criteria](plans/personal-mvp.md)                            |
| What skills could Lore offer?                      | [Onboarding, learning and code review proposal](plans/developer-enablement.md)                |
| How does the Charm TUI work?                       | [Charm TUI and terminal design plan](plans/charm-tui.md)                                      |
| What comes next?                                   | [Roadmap](plans/roadmap.md) and [changelog](../CHANGELOG.md)                                  |
| What evidence is needed for stabilization and 1.0? | [Stabilization and 1.0 readiness](plans/stabilization.md)                                     |

## Maintaining these docs

Run `pnpm run docs:dev` (see the [documentation site](../site/README.md)) to browse rendered docs
locally, or read any Markdown file here directly.

The [Astro documentation site](../site/README.md) (`@staleco/lore-site`) renders the five flagship
pages (`index`, `getting-started`, `cli`, `mcp` and `clients`) alongside the allowlisted Markdown
under `docs/` using the shared [stylesheet](../site/src/styles/global.css) and
[client script](../site/public/site.js). Keep flagship examples aligned with the
[CLI reference](reference/cli.md), [MCP contract](reference/mcp-compatibility.md),
[client compatibility](reference/client-compatibility.md) and
[example policy](architecture/configuration.md#example-policy). Review site components and public
Markdown as public content. The [Pages workflow](../.github/workflows/pages.yml) assembles verified
release snapshots automatically after a successful release. A manual dispatch can retry publication
or refresh an approved unreleased preview.

Follow the [GitHub Pages publishing guide](guides/github-pages.md) for repository setup, manual
workflow dispatch, allowlist updates and troubleshooting.

Use relative Markdown links and examples invented for Lore. Keep architecture descriptions aligned
with implementation, labeling designs that are still targets. Record rationale in decisions, planned
work in plans and observable behavior in reference pages. Add task guides and release notes when
their workflows are available. Link new pages from this index or the relevant section index.

## Use Lore to read these docs

[Register the Lore checkout](../README.md#try-lore-on-its-own-docs) to search and read this
directory with the CLI. The [policy](../lore.config.json) resolves `./docs` from the repository
root. For example, `README.md` refers to this index. Automated tests still use isolated synthetic
projects.

Lore keeps [four-digit decisions](decisions/README.md#recording-a-decision) directly in `decisions/`
using `"bucketSize": null`, so `next_adr_number` suggests `decisions/<number>-` with
`bucketDirectory: null`.
