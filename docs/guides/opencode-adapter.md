# Try the OpenCode adapter

**Global installation is preview-only.** To check whether the assistant can use Lore, start with the
temporary plugin below. It uses the [same adapter](../../src/clients/opencode/plugin.ts) as the
global preview. Real OpenCode discovery and tool calls remain unverified.

## Try a standalone conversation

**MVP 3M · Separate authorization required.** Use one trusted OpenCode V2 terminal on your Mac, one
new conversation and two read-only calls. The
[helper](../../tests/verification/opencode/terminal.ts) prepares a temporary plugin and synthetic
Atlas project with its own registry.

OpenCode's [standalone mode](https://opencode.ai/docs/cli/#background-service) starts a private
server. It can still load your usual settings, other plugins and MCP servers, save history and send
context to your selected model. Review the
[scope](../plans/client-verification.md#standalone-terminal-check) before authorizing the temporary
files, client launch, model use and cleanup. Use a trusted temporary base and two ordinary terminals
with the same `TMPDIR`. Leave unrelated registrations alone.

### Prepare and open

From the trusted Lore checkout with [Node.js 24.20.0](../../.node-version), run in terminal one:

```sh
node tests/verification/opencode/terminal.ts --prepare-plugin
```

Keep it open. Copy the **one command it prints** into terminal two once authorized. It runs
`opencode --standalone` with a new, empty `workspace` directory. Do not add a project flag, copy a
plugin into a checkout or change `XDG_CONFIG_HOME`. The helper gives you **15 minutes** including
shutdown. It does not start or stop OpenCode.

OpenCode [discovers plugins](https://opencode.ai/docs/plugins/#discover) under `.opencode/plugins/`
in [ancestor directories](https://opencode.ai/docs/config/#locations). The temporary parent holds
`lore.ts` in that location. Only the workspace is linked. The registry, policy and Markdown are
outside it. The loader uses the helper's Node executable and the trusted checkout.

### Ask the assistant

1. In the new terminal, open `/mcps`. Look for one connected `lore_` server followed by 32 lowercase
   hexadecimal digits. If missing, disconnected or ambiguous, stop. Do not add a server by hand.
2. Use `/new` in that workspace after the plugin loads. Only a fresh conversation observed by the
   plugin can use its tools. Send this prompt:

   > Use only Lore's MCP tools. Search for "architecture", read the matching decision and tell me
   > what it chose and why. Cite the document path. If Lore is unavailable, stop.

3. Inspect both tool calls in the conversation. They must use the same generated server:

   | Tool suffix    | Expected observation                                                  |
   | -------------- | --------------------------------------------------------------------- |
   | `_search_docs` | Query `architecture` finds only `decisions/0001-example.md`.          |
   | `_read_doc`    | Reading that path reveals SQLite for offline search, even on a train. |

The search snippet omits the answer. A plausible summary alone cannot verify the read. If asked,
allow only the two intended reads for this turn. The [guard](../../src/clients/opencode/session.ts)
checks both the short `lore_` action and the generated action. Stop on another tool, a write
request, unexpected content or a failed call. Do not fall back to shell or file tools.

### Close and recover

On success or failure, exit the standalone client. Confirm the private server and its Lore child
have exited before typing `done` and pressing Enter in terminal one. Use the unique trial directory
to distinguish this run when checking processes privately. Leave the shared service running.

`Synthetic fixtures removed.` (exit `0`) confirms only that the helper checked and removed its
files. It cannot remove OpenCode history or verify the conversation. Never run
`lore restore opencode` for this temporary plugin. That command targets the global installation.

If ownership or shutdown is uncertain, press Ctrl+C in the helper and keep the trial for review.
Timeout, interruption, unexpected input or changed files also stop cleanup (exit `1`). The loader
can remain discoverable there. Avoid reopening the directory until you confirm closure and inspect
that exact tree privately. Never remove files by prefix. Invalid arguments or a noninteractive
terminal exit `2` before setup.

## Keep projects separate

The preview targets **a fresh conversation in each checkout**. For example, open Atlas in one
terminal and Meridian in another. Start a new conversation in each. This workflow still needs
verification in OpenCode.

OpenCode 2.5.1 can keep earlier messages and instructions when you move a conversation or copy it
into a fork. Even a checkout with no Lore access could then have Atlas content in its history.
Disconnecting Lore cannot remove those messages.

- **Changing projects?** Start a new conversation in the destination. Do not move, fork or resume
  the old conversation there. If you already moved it, stop using that conversation.
- **Changing which project a checkout links to?** A new chat alone can reuse the old connection. End
  the affected conversations and confirm the old registration and server have stopped before
  relinking. The [handoff](../plans/opencode-isolation.md#what-must-restart) is unverified. If you
  cannot confirm it, use the [read-only CLI](../reference/cli.md#document-commands) instead.
- **Seeing the wrong project in a fresh conversation?** Stop using the integration and
  [report it privately](../../SECURITY.md). This is a failure even if a later read looks correct.

## Preview the change

For the global preview, use the [pinned tools](../../CONTRIBUTING.md#local-setup), an
[initialized registry](manage-projects.md) and an existing OpenCode configuration directory.

```sh
pnpm lore status --workspace /example/dashboard/src
pnpm lore install opencode
```

Substitute a linked local directory. The first command should report a verified binding and five
tools. The second checks the proposed global plugin location without writing. It reports a preview
or an actionable conflict. `install opencode --apply` currently exits `1` before any change.

The [planned live exercise](verify-opencode.md) requires a disposable harness and separate
authorization. A successful preview does not establish that OpenCode loaded the plugin.

The proposed plugin applies to every eligible local location, including future links. It uses
read-only access even for projects registered as writable. It leaves existing client settings and
registrations in place. No project-local configuration is needed.

## Check evidence

```sh
pnpm lore status --platform opencode --workspace /example/dashboard/src
```

Read the adapter, static registration, workspace, probe and connection lines separately. An owned
loader can exist without a static `mcp.servers` entry. Only
[client evidence](../reference/opencode.md#connection-evidence) can report a connection. A global
file may be overridden in the current location.

## Restore an owned adapter

Use the original checkout, configuration base and Node executable. Preview first:

```sh
pnpm lore restore opencode
```

For an authorized restoration, `pnpm lore restore opencode --apply` removes only the unchanged
loader and its receipt. An absent pair is a no-op. The client watches plugin files; check `/mcps` in
each affected location and confirm the baseline registrations. A filesystem change alone cannot
prove that an existing session has ended.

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
