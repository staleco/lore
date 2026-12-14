# Personal MVP

**Goal:** install Lore once on an existing macOS account, register each project and its checkouts
once, then open any linked repository in a supported assistant. Each session should get the right
documentation without a manual project switch. The [roadmap](roadmap.md) tracks the longer release
and adoption sequence.

## What works today

**MVP 1 · Per-user CLI setup (unreleased).**
[Link the CLI](../../README.md#install-the-cli-for-your-account) from a trusted checkout and run
`lore` from another directory. Use [project commands](../guides/manage-projects.md) to register a
policy and link one or more repositories. Check a binding explicitly with
`lore status --workspace PATH`. The [installation tests](../../tests/installation/cliLink.test.ts)
exercise this workflow in disposable homes and check that removal preserves the registry and
documents.

The [registry](../reference/registry.md) lives at `~/.config/lore/projects.json` or under
`$XDG_CONFIG_HOME/lore`. Each project owns its Markdown and policy. The
[MCP server](../architecture/mcp-server.md) supports search, reading, decision lookup and numbering,
edits and creation. Sessions default to read-only. A writable workspace session requires both a
writable registration and an explicit `--read-write` launch. The CLI link does not configure an
assistant.

## Remaining work and acceptance criteria

These are targets. Each slice needs its own review. Check
[client evidence](../reference/client-compatibility.md) before proposing an adapter.

2. **Simplify onboarding.** Build on the existing CLI and registry. Make registering a policy,
   associating multiple repositories and diagnosing a missing link easy to repeat. Demonstrate
   idempotence and conflict recovery without changing a working mapping or silently granting writes.
3. **OpenCode.** Start with the [preview adapter](../guides/opencode-adapter.md). Establish how to
   verify a native build on the same account, then test SDK loading, per-location selection, denial,
   reconnection and unloading under the [verification plan](client-verification.md).
4. **Codex.** Start with the [CLI surface](../reference/codex.md). Establish a trustworthy session
   workspace and configuration precedence before implementing reversible setup. Verify editor
   surfaces independently.
5. **Antigravity.** Check the [target surface](../reference/antigravity.md) for trustworthy folder
   identity, including multi-root windows. Prove separate lifetimes and restoration before enabling
   installation.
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
