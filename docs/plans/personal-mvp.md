# Personal MVP

**Goal:** install Lore once on an existing macOS account, register each project and its checkouts
once, then open any linked repository in a supported assistant. Each session should get the right
documentation without a manual project switch. The [roadmap](roadmap.md) tracks the longer release
and adoption sequence.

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

3. **OpenCode · paused at level 4.** Resume when new evidence addresses the
   [isolation and observation gaps](opencode-isolation.md#live-readiness-review). The MVP 3A
   [restricted Node preflight](../reference/client-compatibility.md#mvp-3a-node-preflight) passed
   with both experimental options. For MVP 3B, establish
   [isolation and recovery](../guides/verify-opencode.md#plan-a-live-run) for the exact client,
   private server and MCP children before a separately authorized trial of the
   [preview adapter](../guides/opencode-adapter.md). Verify SDK loading, per-location selection,
   denial, reconnection and unloading under the [verification plan](client-verification.md).
4. **Codex CLI · paused at level 2.** The
   [synthetic preview](../reference/client-compatibility.md#mvp-4b-synthetic-codex-launch-preview)
   paired one explicit directory with the right project. Resume when the
   [effective launch and workspace](../reference/client-compatibility.md#mvp-4c-codex-configuration-isolation)
   can be verified before tools appear, including after a directory change. Verify editors
   separately.
5. **Antigravity · paused at level 2.** The
   [host check](../reference/client-compatibility.md#mvp-5b-antigravity-host-check) identified an
   Intel CLI package. Resume when a local host can enforce one checkout and one verified launch per
   session, including after folder changes. Confirm runtime compatibility and independent cleanup.
6. **Verify daily use.** In authorized trials, open two projects concurrently and link a second
   checkout to one of them. Confirm every supported session sees only its own content and tools,
   including after reconnect. An unlinked checkout containing `docs/` must stay inactive. Verify
   restricted access and exercise writes only on synthetic documents. Rehearse rollback before
   considering a separately authorized [adopter pilot](roadmap.md#adoption-and-rollback).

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
