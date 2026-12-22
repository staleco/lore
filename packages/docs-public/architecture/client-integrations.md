# Client integrations

**Level 4 experimental OpenCode plugin; inspection for six clients.** The
[verification plan](../../../docs/plans/client-verification.md) applies the
[readiness criteria](../reference/client-compatibility.md#readiness-levels) to each client. See
[client compatibility](../reference/client-compatibility.md) and
[proposed ADR 0010](../../../docs/decisions/0010-client-integrations.md).

## VS Code inspection

The [VS Code adapter](../../../src/clients/vscode/registration.ts) identifies portable `mcpServers`
or editor-managed `servers` by structure. The [file reader](../../../src/clients/configuration.ts)
tries strict JSON first and can retry the same bounded bytes as JSONC. Only the editor format
accepts that fallback. Mixed collections fail before registration selection.

Both formats share literal launch checks. [Editor validation](../../../src/clients/vscode/editor.ts)
checks input declarations, development settings and sandbox rules as data. No input, launch
directory or file location can supply a probe binding. The format does not establish which client
loaded or forwarded the entry. See the
[provider evaluation](../reference/client-compatibility.md#vs-code-installation-prerequisites).

## Cursor inspection

The [Cursor adapter](../../../src/clients/cursor/registration.ts) checks a single `mcp.json` file.
It uses the [shared stdio checks](../../../src/clients/mcpServers.ts) for explicit or implied stdio.
An `envFile` reference or interpolation leaves the launch unverifiable. The adapter never reads a
second file or uses the configuration directory as a workspace. Only literal launch evidence reaches
diagnostics. See the
[extension API evaluation](../reference/client-compatibility.md#cursor-installation-prerequisites).

## Antigravity inspection

The [Antigravity adapter](../../../src/clients/antigravity/registration.ts) checks one explicit
`mcp_config.json`. It shares [standalone file validation](../../../src/clients/mcpServers.ts) with
Claude Code but interprets its own transport fields, timeouts, disabled state and tool filters.
Neither the file location nor a launch directory establishes a trusted binding. In a multi-root
session, an already running server can have the same name as an entry in another file. See the
[installation evaluation](../reference/client-compatibility.md#antigravity-installation-prerequisites).

## Claude Code inspection

The [Claude Code adapter](../../../src/clients/claude-code/registration.ts) checks one standalone
`mcpServers` object. It compares the selected launch with the diagnostic target and uses only a
recognized registration's name to match an optional
[initialization event](../reference/claude-code.md#connection-evidence). It cannot establish
approval, effective scope or the active worktree. A process environment may still refer to the
original project after a worktree transition. See the
[installation evaluation](../reference/client-compatibility.md#claude-code-installation-prerequisites).

## Codex inspection

The [Codex adapter](../../../src/clients/codex/registration.ts) receives only an explicitly supplied
registration. It compares launch selectors with the independent
[diagnostic target](diagnostics.md#from-command-to-report). A configured command directory and
environment do not identify the active workspace. The adapter reads no configuration layers and owns
no files to restore.

## From location to server

The adapter requires OpenCode to scope global plugin setup to each location. The
[planned live exercise](../../../docs/guides/verify-opencode.md) must verify this on one host. A
static global command naming a single project would expose that project's instructions in other
locations. The [loader](../../../src/clients/opencode/artifact.ts) uses the host's
`@opencode/plugin` API and imports the [adapter](../../../src/clients/opencode/plugin.ts) from the
trusted Lore checkout. The loader captures the absolute Node executable, server entrypoint and
configuration base at install time. Lore does not install packages into the client.

1. The adapter requires the V2 `ctx.mcp.transform` API. It reads `ctx.location.directory` at setup.
   It declines locations with a `workspaceID` until their filesystem identity is verified. It never
   substitutes a session ID, project root, configured command or process directory.
2. The [workspace check](../../../src/clients/opencode/workspace.ts) rejects substitution syntax and
   applies [the same resolution contract](configuration.md#resolution-contract) as the CLI. An
   invalid location gets no transform. Setup captures a salted
   [binding assertion](../../../src/projects/bindingAssertion.ts) without discovering documents.
3. Each setup draws an independent 128-bit random value. The server name is `lore_` followed by its
   32 lowercase hexadecimal digits. A synchronous transform reuses this name on replay. A
   pre-existing `lore` or activation name, even disabled or normalized from punctuation, stops
   registration and revokes the activation. The [launch](../../../src/clients/opencode/launch.ts)
   repeats the same `--workspace`, `--read-only` and `--expect-binding` arguments with `pool: false`
   and `codemode: false` for direct tools. `protocol: "legacy"` requests the classic MCP handshake.
   The child inherits the client's environment with the installation's `XDG_CONFIG_HOME` explicitly
   selected.
4. The server resolves the workspace again at startup. A missing, invalid or changed binding fails
   before initialization. A running session stays fixed. Unloading revokes access before disposing
   transforms and hooks. No background watcher tracks registry changes.

[Static inspection](../../../src/clients/launch.ts) reports an asserted binding as `unknown` even if
the workspace argument matches. Only the server checks the assertion against the current binding.

The checkout and client host are trusted executable code. Moving the checkout or Node executable can
break loading and automatic restoration. Restore first. A host that reuses one plugin instance
across unrelated locations cannot satisfy this contract.

### OpenCode session checks

The [event observer](../../../src/clients/opencode/conversations.ts) tracks up to 64 local top-level
sessions per activation. Only `session.created` for the exact directory can admit one. Missing the
event, reaching capacity or resuming a session from before setup leaves it ineligible. Move, archive
and deletion events retire the session. Loss of the feed revokes the activation.

The [tool guard](../../../src/clients/opencode/session.ts) removes this activation's five direct
read definitions from ineligible context, generation and compaction requests. Wrapped calls check
`session.get` before and after the original `lore_<tool>` permission check and after execution. A
failed lookup, changed location, parent, fork or archive retires the session. The host's MCP
executor still checks the generated action. The evaluation hook can only deny: it requires a
matching session, agent, message, call ID and action while the wrapper is executing. Results without
that check are withheld. Both permission checks can prompt.

At most eight calls may be outstanding per activation. Cancellation, retirement or the 30-second
deadline stops waiting. Work that ignores cancellation occupies a slot until it settles. These
checks cannot retract metadata or history or guarantee atomic delivery inside OpenCode. See
[session isolation](../../../docs/plans/opencode-isolation.md#session-isolation).

## Publication and restoration

The [installer](../../../src/clients/opencode/installation.ts) targets one global loader,
`opencode/plugins/lore.ts`, and one private receipt, `lore/opencode-plugin.json`, relative to the
developer's [configuration base](../reference/registry.md). These fixed paths do not come from
client data. Project files, `projects.json` and client JSON/JSONC stay byte-for-byte intact.

- Require an initialized registry, an existing owned client directory, safe ancestors and no overlap
  with registered checkouts, policies or documentation trees. Reject links, shared files, competing
  plugin names, multiple global settings files and conflicting MCP registrations.
  [Preflight](../../../src/clients/opencode/preflight.ts) uses the bounded settings reader. It
  checks the relevant V2 fields, not the complete client schema or every configuration layer.
- Application takes the registry writer lock and rechecks directory identity and separation.
  [Publication](../../../src/clients/opencode/publication.ts) stages a private file with an
  undiscovered suffix, flushes it and publishes its receipt before creating the plugin by exclusive
  hard link. A competing creator wins. A repeat installation checks ownership and leaves the file
  intact.
- The version 1 receipt identifies the plugin and directory by device, inode and birth time and
  records whether Lore created the directory.
  [Ownership checks](../../../src/clients/opencode/ownership.ts) compare exact generated bytes,
  identities and private modes. No path from a receipt is executed or used as a deletion target.
  Restoration rechecks both files, removes the pair and removes a Lore-created directory only if
  empty. Later edits to settings or unrelated plugins survive.

The two files are not a single atomic transaction. Hard interruption can leave a lock, temporary
file or unmatched receipt. These checks share the
[local filesystem limits](security-and-isolation.md#filesystem-guarantees-and-limits); in particular
a separate writer can race a final unlink. Follow
[recovery guidance](../guides/opencode-adapter.md#recover-a-conflict) for partial state.

## Synthetic verification boundary

The [harness](../../../tests/verification/opencode/run.ts) lives outside the CLI and uses the same
installer against a generated registry. A substitute SDK loads the published loader in one Node
process. The harness checks every launch field against independent expectations, then starts two
read-only servers using trusted paths. It never executes observed commands. This checks the adapter
and MCP processes separately; only a
[live exercise](../../../docs/guides/verify-opencode.md#plan-a-live-run) can establish actual client
routing, discovery and unloading.

The harness records the identities and bytes of files it creates. The installer owns the extra
plugin directory, loader and receipt. Shutdown precedes restoration, and the harness checks the
original tree before removing known files and empty directories. Unconfirmed closure or changed
ownership stops cleanup. These checks assume a trusted checkout and local temporary filesystem.
