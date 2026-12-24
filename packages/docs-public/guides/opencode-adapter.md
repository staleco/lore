# Install Lore globally for OpenCode V2

**Experimental, read-only, checkout only.** Install once for your account from a
[source checkout](../reference/cli.md#source-checkout), then open each linked checkout with
`opencode`. The npm package omits OpenCode plugin management; use the
[manual setup guide](local-mcp-server.md) for npm-based MCP launches instead. The plugin uses the
directory OpenCode supplies to select a project. It needs no project-local plugin or fixed project
in client settings. The
[first live read](../reference/client-compatibility.md#mvp-3n-experimental-global-installation),
[concurrent two-project reads](../reference/client-compatibility.md#mvp-6a-concurrent-reads) and
[second-checkout, fresh-restart and live restoration checks](../reference/client-compatibility.md#mvp-6b-second-checkout-restart-writes-and-restoration)
succeeded; remaining Level 5 isolation checks are
[delayed until upgraded hardware](../../../docs/plans/roadmap.md#after-a-mac-upgrade).

## Preview the change

Use the [checkout CLI installer](../reference/cli.md#source-checkout) from a trusted, stable
checkout with the [pinned tools](../../../CONTRIBUTING.md#local-setup). Use the same configuration
base as OpenCode: `~/.config` by default, or the absolute `XDG_CONFIG_HOME` when set. The
`opencode/` directory must already exist and belong to you. No `opencode.json` or `opencode.jsonc`
file is required.

[Set up the two example projects](manage-projects.md) before the first check. Start with Project 1's
frontend and its shared `hello.md`. The [MCP walkthrough](local-mcp-server.md) explains how the
client launches a separate server for each linked workspace.

```sh
lore status --workspace "$HOME/Code/project-1/frontend"
lore install opencode
```

Check for `Project: project-1` and five read-only tools. The second command previews the global
change without writing. Resolve any [conflict](#recover-a-conflict) first.

## Install for your account

Review all links before applying. The plugin can activate in **every eligible linked workspace**,
including future links. It launches Lore read-only even when the project allows writes. OpenCode
[watches its plugin directory](https://opencode.ai/docs/plugins/#reload), so the change can affect a
running service immediately. Obtain separate authorization for workstation changes and
[live use](../../../docs/plans/client-verification.md#global-terminal-check).

```sh
lore install opencode --experimental --apply
```

Lore creates `opencode/plugins/lore.ts` and the private ownership receipt
`lore/opencode-plugin.json` under the configuration base. It creates `plugins/` if needed and leaves
`lore/projects.json`, OpenCode settings and other registrations intact. Repeating the command checks
the existing pair. Restore before moving the checkout or changing the Node executable.

`--experimental` alone still previews. `--apply` alone exits `1` while support is unverified.
Installation confirms the files on disk. Only OpenCode can demonstrate that it loaded the plugin.

## Check evidence

```sh
lore status --platform opencode --workspace "$HOME/Code/project-1/frontend"
```

Expect an installed adapter and eligible restoration. A missing static `mcp.servers` registration is
normal because the plugin adds the server at runtime. A successful probe is independent of the
[client connection](../reference/opencode.md#connection-evidence).

From the linked frontend checkout, start `opencode` normally. Use a fresh conversation and synthetic
data only. OpenCode can load other settings, save history and send context to your model.

```sh
cd "$HOME/Code/project-1/frontend" && opencode
```

1. In the new terminal, open `/mcps`. Look for one connected `lore_` server followed by 32 lowercase
   hexadecimal digits. If you just linked a previously unlinked checkout and Lore is missing,
   confirm the workspace binding above. When other sessions can tolerate a reload, try `/reload`
   once and check `/mcps` again. A reload can affect other open locations. If the server is still
   missing, disconnected or ambiguous, stop. Do not add a server by hand.
2. Use `/new` in that workspace after the plugin loads. Only a fresh conversation observed by the
   plugin can use its tools. Send this prompt:

   > Use only Lore's MCP tools. Search for "hello.md", read the matching document and tell me what
   > it says. Cite the document path. If Lore is unavailable, stop.

3. Inspect both tool calls in the conversation. They must use the same generated server:

   | Tool suffix    | Expected observation                        |
   | -------------- | ------------------------------------------- |
   | `_search_docs` | Query `hello.md` finds the path `hello.md`. |
   | `_read_doc`    | The first line is `Hello from Project 1`.   |

The query matches the path only. A plausible summary alone cannot verify the read. If asked, allow
only the two intended reads for this turn. The [guard](../../../src/clients/opencode/session.ts)
checks both the short `lore_` action and the generated action. Stop on another tool, a write
request, unexpected content or a failed call. Do not fall back to shell or file tools.

## Keep projects separate

The plugin targets **a fresh conversation in each checkout**. To use Project 2 alongside Project 1,
open a second terminal:

```sh
cd "$HOME/Code/project-2/api" && opencode
```

Check `/mcps` and use `/new` in that location. Repeat the prompt above. Expect a different Lore
server and `Hello from Project 2`. The frontend should still read `Hello from Project 1`. Opening
Project 1's backend in its own session also returns Project 1's document.

Concurrent reads ([MVP 6A](../reference/client-compatibility.md#mvp-6a-concurrent-reads)) and
second-checkout, fresh-restart and live restoration checks
([MVP 6B](../reference/client-compatibility.md#mvp-6b-second-checkout-restart-writes-and-restoration))
succeeded; remaining Level 5 isolation checks are
[delayed until upgraded hardware](../../../docs/plans/roadmap.md#after-a-mac-upgrade).

OpenCode 2.5.1 can keep earlier messages and instructions when you move a conversation or copy it
into a fork. Even a checkout with no Lore access could then have Project 1 content in its history.
Disconnecting Lore cannot remove those messages.

- **Changing projects?** Start a new conversation in the destination. Do not move, fork or resume
  the old conversation there. If you already moved it, stop using that conversation.
- **Changing which project a checkout links to?** A new chat alone can reuse the old connection. End
  the affected conversations and confirm the old registration and server have stopped before
  relinking. The [handoff](../../../docs/plans/opencode-isolation.md#what-must-restart) is
  unverified. If you cannot confirm it, use the
  [read-only CLI](../reference/cli.md#document-commands) instead.
- **Seeing the wrong project in a fresh conversation?** Stop using the integration and
  [report it privately](../../../SECURITY.md). This is a failure even if a later read looks correct.

## Restore an owned adapter

Use the original checkout, configuration base and Node executable. Preview first:

```sh
lore restore opencode
```

For an authorized restoration, `lore restore opencode --apply` removes only the unchanged loader and
its receipt. An absent pair is a no-op. The client watches plugin files; check `/mcps` in each
affected location and confirm the baseline registrations. A filesystem change alone cannot prove
that an existing session has ended. Closing a terminal can leave the shared service running. Confirm
the affected Lore processes have exited before changing links or removing fixtures.

## Recover a conflict

Stop automatic changes if a file is modified, linked, replaced or missing its counterpart. Check the
intended configuration base and review `opencode/plugins/lore.ts` and `lore/opencode-plugin.json`
privately. Preserve developer edits. For a moved checkout, try the original trusted paths first. Do
not reconstruct receipts from untrusted files.

After interruption, confirm no writer is active. Follow the
[lock recovery procedure](registry-recovery.md). Check hidden `.lore-*.tmp` files in the plugin
directory and `.projects-*.tmp` files beside the receipt. Only a maintainer who can establish
ownership should reconcile leftovers or an incomplete pair. Repeat the preview and check other
plugins and settings before reconnecting.

## Try a standalone conversation

**Deferred until after MVP 6.** The
[local check](../../../docs/plans/client-verification.md#standalone-terminal-check) uses a temporary
ancestor plugin instead of global discovery. Only consider it with no global Lore plugin active and
separate authorization for the client, model, temporary files and cleanup.

From the trusted Lore checkout, run `node tests/verification/opencode/terminal.ts --prepare-plugin`.
Keep the helper open and run the printed `opencode --standalone` command in another terminal with
the same `TMPDIR`. This private server can still use your normal settings and history. Check `/mcps`
and start a fresh conversation. Ask Lore to search for `architecture` and read the matching
decision. Expect `decisions/0001-example.md` and SQLite for offline search on a train.

Within 15 minutes, exit the client and confirm the private server and Lore child have stopped. Type
`done` in the helper to remove its unchanged files. Never use the global restore command for this
plugin. If uncertain, press Ctrl+C to retain the tree. Timeout, unexpected input or changed files
also stop cleanup. The loader can remain discoverable there. Review that exact directory privately
before reopening or removing it.
