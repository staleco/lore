# Lore documentation

Setup, project selection, document commands, MCP and client inspection for Lore. These pages
describe Lore's current pre-1.0 behavior. Decisions, engineering standards and plans live in the
[developer documentation](../../docs/README.md).

## Start here on macOS

1. [Choose an installer](reference/cli.md#cli-setup) and
   [verify your first read](../../README.md#quick-start). Published npm packages include `lore` and
   `lore-mcp` for Intel Macs with Node.js 24. Use a checkout for the TUI or OpenCode plugin
   management.
2. [Set up Project 1 and Project 2](guides/manage-projects.md). Give each group of repositories its
   own shared docs. Prefer an editor? [Create the files by hand](guides/registry-design.md) with a
   complete `projects.json` example.
3. [Switch projects or use both at once](guides/workspace-selection.md) from Terminal, the TUI or an
   MCP client.
4. [Connect Lore to your AI assistant](guides/local-mcp-server.md) and verify both projects.
5. [Browse and search](guides/browse-and-read-docs.md) or
   [troubleshoot setup](guides/troubleshooting.md).

## Find a guide or reference

| Question                                     | Read                                                                                          |
| -------------------------------------------- | --------------------------------------------------------------------------------------------- |
| What features exist or are planned?          | [Features map](reference/features.md)                                                         |
| What belongs in each module?                 | [Architecture overview](architecture/overview.md)                                             |
| How do I install or remove the CLI?          | [npm, checkout and Docker](reference/cli.md#cli-setup)                                        |
| How do I opt out of product analytics?       | [Control product telemetry](guides/telemetry.md)                                              |
| How do I initialize a project?               | [Create a starter policy](reference/cli.md#project-initialization)                            |
| How do I preview or validate a policy?       | [Policy commands](reference/cli.md#policy-commands)                                           |
| What does each key in `lore.config.json` do? | [Project policy reference](reference/lore-config.md)                                          |
| How do I check my installation?              | [CLI reference](reference/cli.md) and [troubleshooting](guides/troubleshooting.md)            |
| How do I generate shell completions?         | [CLI commands](reference/cli.md#commands)                                                     |
| How do I browse and read docs in CLI?        | [Browse, search and read docs](guides/browse-and-read-docs.md)                                |
| How do I audit links and ADR metadata?       | [Documentation audit](reference/cli.md#document-commands)                                     |
| How do I use the interactive TUI?            | [Use the interactive Charm TUI](guides/charm-tui.md)                                          |
| How do I onboard or link interactively?      | [Charm TUI onboarding](guides/charm-tui.md#onboard-or-link-a-project-with-lore-tui-onboard)   |
| How do I use prompts or save progress?       | [Skill commands](reference/cli.md#skill-commands)                                             |
| Can I try two projects without setup?        | [Disposable CLI walkthrough](guides/manual-opencode.md)                                       |
| What can a probe verify?                     | [Diagnostic evidence](architecture/diagnostics.md)                                            |
| How do I inspect a registration?             | [OpenCode V2](reference/opencode.md) or [Codex CLI](reference/codex.md)                       |
| How do I check a Claude Code file?           | [Claude Code registration and connection](reference/claude-code.md)                           |
| How do I check Antigravity settings?         | [Antigravity registration](reference/antigravity.md)                                          |
| How do I check a Cursor file?                | [Cursor registration](reference/cursor.md)                                                    |
| How do I check a VS Code file?               | [Portable and editor-managed registrations](reference/vscode.md)                              |
| Which clients can I install?                 | [Client compatibility](reference/client-compatibility.md)                                     |
| How can I try Lore in OpenCode?              | [Experimental global installation](guides/opencode-adapter.md)                                |
| How do I preview or restore?                 | [OpenCode adapter](guides/opencode-adapter.md)                                                |
| How does the plugin select a project?        | [Client integrations](architecture/client-integrations.md)                                    |
| How do I link repositories?                  | [Manage projects](guides/manage-projects.md) and [registry format](reference/registry.md)     |
| How does the global registry work?           | [Understand and edit the registry](guides/registry-design.md)                                 |
| How do I enable assisted discovery?          | [Discovery preference](reference/registry.md#discovery-preference)                            |
| Which project owns a workspace?              | [Select a workspace](guides/workspace-selection.md)                                           |
| How are mappings protected?                  | [Registry architecture](architecture/registry.md) and [recovery](guides/registry-recovery.md) |
| How do I connect an AI assistant?            | [MCP setup and first read](guides/local-mcp-server.md)                                        |
| How do I test MCP without a client?          | [Manual protocol walkthrough](guides/local-mcp-server.md#prepare-a-read-only-project)         |
| How does a request reach the engine?         | [MCP server](architecture/mcp-server.md)                                                      |
| How do I use the internal engine?            | [Document engine](architecture/document-engine.md)                                            |
| Who chooses the project and policy?          | [Configuration and ownership](architecture/configuration.md)                                  |
| When must access be denied?                  | [Security and isolation](architecture/security-and-isolation.md)                              |
| Which methods and tools can I call?          | [MCP compatibility contract](reference/mcp-compatibility.md)                                  |
| What comes next?                             | [Changelog](../../CHANGELOG.md)                                                               |

## Use Lore to read these docs

From the Lore checkout, use the [public policy](../../lore.public.config.json) to
[register these docs](../../README.md#try-lore-on-its-own-docs). Read `README.md` for this index or
`reference/cli.md` for the CLI reference. Paths are relative to `packages/docs-public/`.
