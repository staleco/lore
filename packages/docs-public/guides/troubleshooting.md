# Diagnose a local Lore setup

If the CLI works but your assistant cannot read a document, start with the
[MCP connection checks](local-mcp-server.md#troubleshoot-the-connection).

## Start with the symptom

| Symptom                                        | Start with                                                               |
| ---------------------------------------------- | ------------------------------------------------------------------------ |
| `command not found: lore`                      | [Command not found](#command-not-found)                                  |
| Missing project files or an unexpected project | [Missing files or permissions](#missing-files-or-permissions)            |
| The CLI works but an assistant cannot read     | [MCP connection checks](local-mcp-server.md#troubleshoot-the-connection) |
| The checkout or installation looks wrong       | [1. Check the installation](#1-check-the-installation)                   |
| One project works but another does not         | [3. Check a named project](#3-check-a-named-project)                     |
| A specific client registration fails           | Steps [4](#4-check-opencode-separately)–[9](#9-check-a-vs-code-file)     |

## Command not found

**npm:** check `node --version`, `npm prefix -g`, `command -v lore` and `command -v lore-mcp`. Both
commands belong in the same global `bin` directory. Try `"$(npm prefix -g)/bin/lore" version`. If
that works, check aliases and put that directory on your `PATH`. Switching Node versions can also
switch npm prefixes. Restart your terminal or client after correcting its environment.

- **Package or version missing:** check `npm view @staleco/lore versions` against the public npm
  registry. If the release isn't available, use a
  [source checkout](../reference/cli.md#source-checkout).
- **Unsupported platform:** the npm package requires Intel macOS and Node.js 24. Check
  `node -p 'process.platform + " " + process.arch'` for `darwin x64`. Don't force installation.
- **Wrong version:** check `type -a lore` for competing installations. Remove an old link only
  through its [original installer](../reference/cli.md#cli-setup).

**Checkout:** if Terminal says `command not found: lore`, check the installed command directly:

```sh
command -v node
command -v lore
ls -l "$HOME/.local/bin/lore"
"$HOME/.local/bin/lore" version
```

If the last command works but `lore version` fails or runs another copy, check aliases and try this
in the current Terminal window:

```sh
export PATH="$HOME/.local/bin:$PATH"
command -v lore
lore version
```

Expect the path inside your home folder's `.local/bin`. To keep that PATH in new interactive zsh
windows, add the `export` line once to `~/.zshrc` in your editor and open a new window. The
installer doesn't edit shell settings. For a missing link,
[install the CLI](../../../README.md#quick-start). If the link points to a moved checkout, see
[setup recovery](../reference/cli.md#cli-setup).

## Missing files or permissions

- **`lore init` didn't create project files:** check `pwd` and whether you used `--registry-only`.
  You can also [create the policy and docs manually](registry-design.md#create-the-project-files).
- **Missing or empty registry:** run `echo "${XDG_CONFIG_HOME:-$HOME/.config}/lore"` in each
  terminal. Confirm both use the same directory before creating anything.
- **Unsafe registry:**
  [check ownership and permissions](registry-design.md#verify-permissions-and-links). The private
  folder needs `0700`, its file `0600`. Check for symlinks or an enclosing checkout. Preserve an
  existing registry and follow [recovery](registry-recovery.md) before retrying.
- **Unexpected project:** run `lore status --workspace "$PWD"`. Compare the result with
  `lore project show project-1` and `lore project show project-2`.
  [Switch by ID](workspace-selection.md) for a one-off read. Only change the link if the folder
  itself belongs to the wrong group.

For deeper checks, start with the installed `lore` command (or `pnpm lore` from the Lore checkout
with the [pinned tools](../../../CONTRIBUTING.md#local-setup)). Run each check separately. They
require no running client and make no repairs.

## 1. Check the installation

With npm, skip the checkout commands below and run `lore version` and `lore status`. From a Lore
checkout:

```sh
pnpm lore version
pnpm lore status
```

Expect the [manifest version](../../../package.json), Node.js 24 and
`Local installation: available`. If Node cannot load the CLI, select the pinned runtime first. For a
missing entrypoint check that [`src/mcp/server.ts`](../../../src/mcp/server.ts) exists in the same
checkout. An unspecified binding and an untested probe are expected at this step.

## 2. Test the project independently

Prepare [Project 1](manage-projects.md) or use a trusted policy. Substitute its absolute path:

```sh
lore doctor --config "$HOME/Code/project-1/documentation/lore.config.json"
```

Look for the responding `lore` version, matching versions, five tools, read-only mode and zero
failures. Read the first failed check alongside its stderr guidance:

- **Binding:** check policy readability,
  [required fields](../architecture/configuration.md#example-policy) and the directory relative to
  the policy. A supplied `--root` must identify the same directory.
- **Launch or exit:** check the entrypoint, policy and root again. They must still be available when
  the child starts. Retry with the small example project to isolate a project-specific failure.
- **Timeout or output limit:** the child has been stopped. Check local disk responsiveness and the
  size of the project's catalog and conventions against the
  [probe limits](../architecture/diagnostics.md#probe-lifecycle).
- **Preview:** if initialization passed but ADR numbering is exhausted, review the project's
  decision policy with its owner. The server responded; `describe_docs` could not return a preview.
- **Identity, protocol, catalog or access:** verify your installation and compare the reported
  versions and tools with the [MCP contract](../reference/mcp-compatibility.md). Resolve unexpected
  write access before relying on a restricted session.

## 3. Check a named project

If a direct probe works but `lore status --project project-1` fails, check the intended home,
`lore project list` and `lore project show project-1`. Compare both stored paths with the policy you
tested. A stale binding cannot silently follow a new root. See
[registry recovery](registry-recovery.md) for missing directories, conflicts or interrupted writes.

If the named project works but `status --workspace` fails, check the linked checkout, nested
repositories and aliases using the [workspace guide](workspace-selection.md#resolve-a-failure).

## 4. Check OpenCode separately

```sh
lore status --platform opencode
```

If the registration is missing, check the reported scope. Use `--client-config` for a specific file
and `--server` for a specific name. For `disabled`, confirm the intended setting. If the
registration looks correct but the connection is unknown, check `/mcps` in the intended location or
supply a [current snapshot](../reference/opencode.md#connection-evidence). Compare the effective
client settings with the inspected file before interpreting a discrepancy.

For a plugin rather than a static command, check the adapter and restoration lines separately.
Follow [adapter recovery](opencode-adapter.md#recover-a-conflict) if restoration is blocked.

## 5. Check a Codex export

For [Codex inspection](../reference/codex.md), supply one `mcp get NAME --json` result. If
`invalid`, check that the export succeeded and produced one object rather than a list or TOML. If
`missing`, check the optional `--server` name. For different arguments, compare the explicit
workspace or policy and root in the intended context. Check `/mcp` in that session separately; the
export cannot confirm a connection.

## 6. Check a Claude Code file

Use `--platform claude-code --client-config "$HOME/lore-mcp-examples/project-1.json"` with an
absolute path to a standalone MCP configuration. Select one entry with `--server` if several match.
If the file looks correct but the server is unavailable, check approval, higher-priority definitions
and `/mcp` in the intended session. A
[system/init event](../reference/claude-code.md#connection-evidence) can show `pending` before a
server finishes starting.

## 7. Check an Antigravity file

Use
`--platform antigravity --client-config "$HOME/Code/project-2/dashboard/.agents/mcp_config.json"`
with the absolute path to the intended file. For `ambiguous`, select the exact entry with
`--server`. If the configured launch differs from the running server, check for a name collision
across personal, workspace and plugin settings. Check **MCP Servers** or the CLI's `/mcp` panel for
connection and tool visibility. A [file inspection](../reference/antigravity.md) cannot verify
either.

## 8. Check a Cursor file

Use `--platform cursor --client-config "$HOME/Code/project-2/dashboard/.cursor/mcp.json"` with the
absolute path to the intended file. If [Cursor inspection](../reference/cursor.md) reports
`unknown`, check for `envFile` or substitutions such as `${workspaceFolder}`. Lore cannot verify the
expanded launch. Check **Customize > MCPs** with the intended folder selected to confirm enablement
and connection.

## 9. Check a VS Code file

Use `--platform vscode --client-config "$HOME/Code/project-2/dashboard/.mcp.json"` with the absolute
path to one [VS Code MCP file](../reference/vscode.md). For `invalid`, check for mixed `mcpServers`
and `servers` keys or comments in portable JSON. For `unknown`, check for variable references or
`envFile`. In **MCP: List Servers**, check the intended session, execution host and enabled tools.
An editor entry may be forwarded to Copilot with different settings.

See the [CLI reference](../reference/cli.md) for exit codes. When reporting a problem, share only
the failing check, software versions and a synthetic reproduction.
