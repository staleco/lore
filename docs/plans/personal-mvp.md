# Personal MVP

**First goal:** install Lore once, link each checkout once and open it in OpenCode on the existing
Mac. A fresh session should find the right documentation without a manual project switch. Verify
this workflow before returning to Codex and Antigravity.

## What works today

**MVP 2 · Project onboarding (unreleased).** [Register a project](../guides/manage-projects.md) and
link several repositories with one `lore project add` command. Repeat `--repo` on `lore link` to add
more. A conflict rejects the entire batch. Check a binding with `lore status --workspace PATH`. An
unlinked workspace gets instructions for selecting a project and linking the checkout.
[Registry tests](../../tests/integration/registry.test.ts) cover the workflow and conflict recovery.

**Direct use · read-only CLI (unreleased).**
[Search and read](../reference/cli.md#document-commands) with an explicit `--workspace` in each
terminal. The [CLI tests](../../src/cli/documents.test.ts) cover project selection, relinking,
policy limits and denial. Direct use does not establish a client connection or satisfy MVP 6.

**MVP 1 · Per-user CLI setup.** [Link the CLI](../../README.md#install-the-cli-for-your-account)
from a trusted checkout and run `lore` from another directory. The
[installation tests](../../tests/installation/cliLink.test.ts) use disposable homes and check that
removal preserves the registry and documents.

The [registry](../reference/registry.md) lives at `~/.config/lore/projects.json` or under
`$XDG_CONFIG_HOME/lore`. Each project owns its Markdown and policy. The
[MCP server](../architecture/mcp-server.md) supports search, reading, decision lookup and numbering,
edits and creation. Sessions default to read-only. A writable workspace session requires both a
writable registration and an explicit `--read-write` launch. The CLI link does not configure an
assistant.

## Remaining work and acceptance criteria

These are targets. Each slice needs its own review. Check
[client evidence](../reference/client-compatibility.md) before proposing an adapter.

**OpenCode first · MVP 3H, synthetic verification only.** The
[global plugin preview](../guides/opencode-adapter.md) pins each registration to the project,
policy, documentation root and access mode verified at setup. An Atlas registration cannot reconnect
to Meridian. The [session guard](opencode-isolation.md#session-isolation) can reject stale reads but
cannot stop OpenCode 2.5.1 from moving prior replies into another project. Concurrent terminal use
remains blocked. For now, use the [read-only CLI](../reference/cli.md#document-commands) from each
checkout.

To change a mapping, first end the affected conversations and retire their registration and server.
Verify the new link, then start with fresh plugin setup, a new connection and an empty conversation.
Opening a new chat alone does not reset the registration. Until the host can demonstrate this
[handoff](opencode-isolation.md#fixed-workspace-bindings), keep the integration in preview. Defer
[live project switching](roadmap.md#live-project-switching) and automatic registry refresh.

The [first read-only check](client-verification.md#first-opencode-read) remains blocked. The
[post-upgrade backlog](roadmap.md#after-a-mac-upgrade) covers additional platform testing. A new Mac
is not a prerequisite for project selection or a substitute for verified client routing.

**MVP 6 · Verify daily use in OpenCode before adding clients.** In separately authorized trials:

- Open two projects concurrently and link another checkout to one. Search and read the same relative
  path with different content. Verify isolation again after a fresh start. An unlinked checkout
  containing `docs/` and an unlinked nested checkout must stay inactive.
- Confirm restricted sessions cannot create or edit documents. In a separately reviewed writable
  session, require both a writable registration and explicit launch consent. Create and edit only
  synthetic Markdown and verify the resulting files in the owning checkout.
- Verify that closing a session cuts off its pending calls while unrelated sessions continue.
  Confirm Lore exits when the host releases its location. Closing one terminal may leave the shared
  service running. Demonstrate reversible setup and restoration before considering a separately
  authorized [adopter pilot](roadmap.md#adoption-and-rollback).

### After the OpenCode workflow

- **MVP 4 · Codex CLI, paused at level 2.** The
  [synthetic preview](../reference/client-compatibility.md#mvp-4b-synthetic-codex-launch-preview)
  paired one explicit directory with the right project. Resume when the
  [effective launch and workspace](../reference/client-compatibility.md#mvp-4c-codex-configuration-isolation)
  can be verified before tools appear, including after a directory change. Verify editors
  separately.
- **MVP 5 · Antigravity, paused at level 2.** The
  [host check](../reference/client-compatibility.md#mvp-5b-antigravity-host-check) identified an
  Intel CLI package. Resume when a local host can enforce one checkout and one verified launch per
  session, including after folder changes. Confirm runtime compatibility and independent cleanup.

## Scope and stopping conditions

Use one developer account, a local checkout and one registry. No container, hosted service or
additional account is required for CLI setup. For each client, plan isolated temporary state and
bounded cleanup on the existing account. If workspace authority or isolation cannot be established,
record the blocker and keep that client at its demonstrated level. Never fall back to a fixed global
project or infer authority from the process directory. Live execution, workstation changes and
adoption require separate authorization.

Keep the existing Claude Code, Cursor and VS Code inspectors. Revisit additional integrations and
broader certification after the three daily clients work. Public distribution would require a
[separate decision](../decisions/0007-releases.md).
[Assisted discovery](roadmap.md#assisted-discovery) remains opt-in future work.
