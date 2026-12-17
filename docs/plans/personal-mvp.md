# Personal MVP

**First goal:** install Lore once, link each checkout once and open it in OpenCode on the existing
Mac. A fresh session should find the right documentation without a manual project switch. Verify
this workflow before returning to Codex and Antigravity.

## What works today

**MVP 6A · Concurrent OpenCode reads.** With Lore and a synthetic Atlas project both linked
read-only, two ordinary `opencode` (`v2.5.1`) terminals discovered distinct Lore servers on first
startup with no `/reload`. Fresh conversations read each project's own `decisions/0004-ownership.md`
simultaneously, and a repeat read in Lore kept its original server and content while Atlas stayed
open. See the [observed results](../reference/client-compatibility.md#mvp-6a-concurrent-reads).

**MVP 3N · First global OpenCode read.** In one linked Lore checkout, the assistant searched for and
read [ADR 0004](../decisions/0004-ownership.md) through the account-wide plugin. The developer used
`/reload` before the server appeared. See the
[observed results](../reference/client-compatibility.md#mvp-3n-experimental-global-installation) and
[first-link workaround](../guides/opencode-adapter.md#check-evidence).

**MVP 2 · Project onboarding (unreleased).** [Register a project](../guides/manage-projects.md) and
link several repositories with one `lore project add` command. Repeat `--repo` on `lore link` to add
more. A conflict rejects the entire batch. Check a binding with `lore status --workspace PATH`. An
unlinked workspace gets instructions for selecting a project and linking the checkout.
[Registry tests](../../tests/integration/registry.test.ts) cover the workflow and conflict recovery.

**Direct use · read-only CLI (unreleased).**
[Search and read](../reference/cli.md#document-commands) with an explicit `--workspace` in each
terminal. The [CLI tests](../../src/cli/documents.test.ts) cover project selection, relinking,
policy limits and denial. Direct use does not establish a client connection or satisfy MVP 6.

**MVP 3L · Optional CLI rehearsal.** [Try two disposable checkouts](../guides/manual-opencode.md)
from ordinary terminals without installing Lore. Compare Atlas and Meridian reads and verify that
two unlinked locations return no documents. The OpenCode shell example still needs a separately
authorized exercise.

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

### MVP 6B: second checkout and fresh restart

**Deferred — finish later · Separate authorization required.** Keep the global plugin installed and
both Lore and synthetic Atlas linked read-only. Link a second independent synthetic checkout
directory to Atlas with `lore link atlas --repo PATH` (without changing Atlas's policy or Lore's
link).

1. Verify all three bindings with `lore status --workspace PATH`. Confirm the second checkout
   resolves to `atlas` read-only with five tools.
2. Start ordinary `opencode` in the second checkout and in Lore. Record first discovery in `/mcps`
   separately from any `/reload`. Start fresh `/new` conversations and confirm the second checkout
   reads Atlas's `decisions/0004-ownership.md` ("Map ownership") via only Lore's MCP tools while
   Lore still reads its own ADR 0004.
3. Close the OpenCode terminals and start fresh `opencode` sessions in Lore and the second Atlas
   checkout. Confirm automatic project selection and distinct servers hold after a fresh start,
   without relinking or manual switching. Stop on mixed results, unexpected tools or lost access.
   Record only sanitized outcomes.

This completes the multi-checkout and restart read checks under MVP 6. Write denial, authorized
synthetic writes, closure and restoration checks remain part of MVP 6. Defer project-local plugin
testing until after MVP 6.

### Scope and limitations

**When an issue comes up**, ask whether it breaks this workflow. Wrong-project data, access in an
unlinked or ambiguous checkout, unauthorized writes and unsafe cleanup block progress on the
affected step. For a limitation outside the workflow, explain the impact and workaround in the user
guide, record when to revisit it in the [roadmap](roadmap.md) and continue. Review deferred issues
after MVP 6.

For example, OpenCode 2.5.1 can carry earlier replies when a conversation moves. Start a new
conversation in the destination instead. See the
[conversation limits](../guides/opencode-adapter.md#keep-projects-separate).

To change a mapping, first end the affected conversations and retire their registration and server.
Verify the new link, then start with fresh plugin setup, a new connection and an empty conversation.
Opening a new chat alone does not reset the registration. Until the host can demonstrate this
[handoff](opencode-isolation.md#fixed-workspace-bindings), keep the integration in preview. Defer
[live project switching](roadmap.md#live-project-switching) and automatic registry refresh.

**MVP 3K · Automated verification remains blocked.** The
[first read-only check](client-verification.md#first-opencode-read) requires evidence of process
ownership, confinement and protocol negotiation. Leave broader platform testing in the
[post-upgrade backlog](roadmap.md#after-a-mac-upgrade).

### MVP 6: daily use in OpenCode

Before adding clients, verify the following in separately authorized trials:

- Two concurrent projects passed
  [MVP 6A](../reference/client-compatibility.md#mvp-6a-concurrent-reads) on the same relative path
  with different content. Still verify linking another checkout to one project and confirm selection
  again after a fresh start. Keep existing denials and defer the
  [broader repository checks](roadmap.md#repository-access-and-sandboxing) until after MVP 6.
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

Use one developer account, a local checkout and one registry. The personal check uses the
developer's normal OpenCode settings and shared service. For verified support, plan isolated client
state and bounded cleanup on the existing account. If workspace authority or isolation cannot be
established, record the blocker and keep that client at its demonstrated level. Never fall back to a
fixed global project or infer authority from the process directory. Live execution, workstation
changes and adoption require separate authorization.

Keep the existing Claude Code, Cursor and VS Code inspectors. Revisit additional integrations and
broader certification after the three daily clients work. Public distribution would require a
[separate decision](../decisions/0007-releases.md).
[Assisted discovery](roadmap.md#assisted-discovery) remains opt-in future work.
