# Personal MVP

**First goal:** install Lore once, link each checkout once and open it in OpenCode on the existing
Mac. A fresh session should find the right documentation without a manual project switch. Verify
this workflow before returning to Codex and Antigravity.

## What works today

**MVP 6B · Second checkout, fresh restart, dual-consent writes and live restoration.** With Lore and
a synthetic Atlas project linked to a second independent checkout (with no local `docs/`), two
ordinary `opencode` (`v2.5.1`) terminals discovered distinct `--read-only --expect-binding` Lore
servers with **no `/reload`**, returned distinct `decisions/0004-ownership.md` documents across a
full exit and fresh restart, verified dual-consent `write_doc`/`edit_doc` vs default read-only
denial on a separate synthetic writable fixture (including `dualConsentWrite.ts --synthetic`), and
passed idempotent `lore restore opencode --apply` with both Lore processes exiting cleanly and no
`lore_` server remaining in `/mcps`. See the
[observed results](../../packages/docs-public/reference/client-compatibility.md#mvp-6b-second-checkout-restart-writes-and-restoration).

**MVP 6A · Concurrent OpenCode reads.** With Lore and a synthetic Atlas project both linked
read-only, two ordinary `opencode` (`v2.5.1`) terminals discovered distinct Lore servers on first
startup with no `/reload`. Fresh conversations read each project's own `decisions/0004-ownership.md`
simultaneously, and a repeat read in Lore kept its original server and content while Atlas stayed
open. See the
[observed results](../../packages/docs-public/reference/client-compatibility.md#mvp-6a-concurrent-reads).

**MVP 3N · First global OpenCode read.** In one linked Lore checkout, the assistant searched for and
read [ADR 0004](../decisions/0004-ownership.md) through the account-wide plugin. The developer used
`/reload` before the server appeared. See the
[observed results](../../packages/docs-public/reference/client-compatibility.md#mvp-3n-experimental-global-installation)
and [first-link workaround](../../packages/docs-public/guides/opencode-adapter.md#check-evidence).

**MVP 2 · Project onboarding (local pre-1.0).**
[Register a project](../../packages/docs-public/guides/manage-projects.md) and link several
repositories with one `lore project add` command. Repeat `--repo` on `lore link` to add more. A
conflict rejects the entire batch. Check a binding with `lore status --workspace PATH`. An unlinked
workspace gets instructions for selecting a project and linking the checkout.
[Registry tests](../../tests/integration/registry.test.ts) cover the workflow and conflict recovery.

**Direct use · read-only CLI (local pre-1.0).**
[Search and read](../../packages/docs-public/reference/cli.md#document-commands) with an explicit
`--workspace` in each terminal. The [CLI tests](../../src/cli/documents.test.ts) cover project
selection, relinking, policy limits and denial. Direct use does not establish a client connection or
satisfy MVP 6.

**MVP 3L · Optional CLI rehearsal.**
[Try two disposable checkouts](../../packages/docs-public/guides/manual-opencode.md) from ordinary
terminals without installing Lore. Compare Atlas and Meridian reads and verify that two unlinked
locations return no documents. The OpenCode shell example still needs a separately authorized
exercise.

**MVP 1 · Per-user CLI setup.** [Link the CLI](../../README.md#install-the-cli) from a trusted
checkout and run `lore` from another directory. The
[installation tests](../../tests/installation/cliLink.test.ts) use disposable homes and check that
removal preserves the registry and documents.

The [registry](../../packages/docs-public/reference/registry.md) lives at
`~/.config/lore/projects.json` or under `$XDG_CONFIG_HOME/lore`. Each project owns its Markdown and
policy. The [MCP server](../../packages/docs-public/architecture/mcp-server.md) supports search,
reading, decision lookup and numbering, edits and creation. Sessions default to read-only. A
writable workspace session requires both a writable registration and an explicit `--read-write`
launch. The CLI link does not configure an assistant.

## Deferred live client testing and follow-up work

**MVP 6B (second checkout, fresh restart, dual-consent writes and live restoration) passed on
2026-12-19, while remaining Level 5 live OpenCode checks stay delayed until upgraded hardware.** Do
not propose remaining Level 5 isolation exercises (in-flight pending-call cutoff, host-enforced
history isolation and stronger OS sandboxing) as the next phase until upgraded hardware is
available. Those checks live in the [upgraded-hardware backlog](roadmap.md#after-a-mac-upgrade), and
OpenCode remains at **level 4 (experimental)** until they are run under separate authorization.

### Scope and limitations

**When an issue comes up**, ask whether it breaks the implemented personal workflow. Wrong-project
data, access in an unlinked or ambiguous checkout, unauthorized writes and unsafe cleanup block
progress on the affected step. For a limitation outside the workflow, explain the impact and
workaround in the user guide, record when to revisit it in the [roadmap](roadmap.md) and continue.

For example, OpenCode 2.5.1 can carry earlier replies when a conversation moves. Start a new
conversation in the destination instead. See the
[conversation limits](../../packages/docs-public/guides/opencode-adapter.md#keep-projects-separate).

To change a mapping, first end the affected conversations and retire their registration and server.
Verify the new link, then start with fresh plugin setup, a new connection and an empty conversation.
Opening a new chat alone does not reset the registration. Until the host can demonstrate this
[handoff](opencode-isolation.md#fixed-workspace-bindings), keep the integration in preview. Defer
[live project switching](roadmap.md#live-project-switching) and automatic registry refresh.

**MVP 3K · Automated live verification remains blocked.** The
[first read-only check](client-verification.md#first-opencode-read) requires evidence of process
ownership, confinement and protocol negotiation. Both automated and manual live client checks wait
in the [upgraded-hardware backlog](roadmap.md#after-a-mac-upgrade).

### Other clients (paused at level 2)

- **MVP 4 · Codex CLI, paused at level 2.** The
  [synthetic preview](../../packages/docs-public/reference/client-compatibility.md#mvp-4b-synthetic-codex-launch-preview)
  paired one explicit directory with the right project. Resume when the
  [effective launch and workspace](../../packages/docs-public/reference/client-compatibility.md#mvp-4c-codex-configuration-isolation)
  can be verified before tools appear, including after a directory change. Verify editors
  separately.
- **MVP 5 · Antigravity, paused at level 2.** The
  [host check](../../packages/docs-public/reference/client-compatibility.md#mvp-5b-antigravity-host-check)
  identified an Intel CLI package. Resume when a local host can enforce one checkout and one
  verified launch per session, including after folder changes. Confirm runtime compatibility and
  independent cleanup.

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
