# Diagnose a local Lore setup

Start from the Lore checkout with the [pinned tools](../../CONTRIBUTING.md#local-setup). Run the
checks separately to see which step failed. They require no running client and make no repairs.

## 1. Check the checkout

```sh
pnpm lore version
pnpm lore status
```

Expect the [manifest version](../../package.json), Node.js 24 and `Local installation: available`.
If Node cannot load the CLI, select the pinned runtime first. For a missing entrypoint check that
[`src/mcp/server.ts`](../../src/mcp/server.ts) exists in the same checkout. An unspecified binding
and an untested probe are expected at this step.

## 2. Test the project independently

Prepare the [synthetic Atlas project](local-mcp-server.md#prepare-a-read-only-project) or use a
trusted policy. Substitute its absolute path:

```sh
pnpm lore doctor --config /absolute/path/to/atlas/lore.config.json
```

Look for the responding `lore` version, matching versions, five tools, read-only mode and zero
failures. Read the first failed check alongside its stderr guidance:

- **Binding:** check policy readability,
  [required fields](../architecture/configuration.md#example-policy) and the directory relative to
  the policy. A supplied `--root` must identify the same directory.
- **Launch or exit:** check the entrypoint, policy and root again. They must still be available when
  the child starts. Retry with the small Atlas fixture to isolate a project-specific failure.
- **Timeout or output limit:** the child has been stopped. Check local disk responsiveness and the
  size of the project's catalog and conventions against the
  [probe limits](../architecture/diagnostics.md#probe-lifecycle).
- **Preview:** if initialization passed but ADR numbering is exhausted, review the project's
  decision policy with its owner. The server responded; `describe_docs` could not return a preview.
- **Identity, protocol, catalog or access:** verify the checkout and compare the reported versions
  and tools with the [MCP contract](../reference/mcp-compatibility.md). Resolve unexpected write
  access before relying on a restricted session.

## 3. Check a named project

If a direct probe works but `pnpm lore status --project atlas` fails, check the intended home,
`pnpm lore project list` and `pnpm lore project show atlas`. Compare both stored paths with the
policy you tested. A stale binding cannot silently follow a new root. See
[registry recovery](registry-recovery.md) for missing directories, conflicts or interrupted writes.

If the named project works but `status --workspace` fails, check the linked checkout, nested
repositories and aliases using the [workspace guide](workspace-selection.md#resolve-a-failure).

## 4. Check OpenCode separately

```sh
pnpm lore status --platform opencode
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

Use `--platform claude-code --client-config /example/dashboard/.mcp.json` with an absolute path to a
standalone MCP configuration. Select one entry with `--server` if several match. If the file looks
correct but the server is unavailable, check approval, higher-priority definitions and `/mcp` in the
intended session. A [system/init event](../reference/claude-code.md#connection-evidence) can show
`pending` before a server finishes starting.

## 7. Check an Antigravity file

Use `--platform antigravity --client-config /example/dashboard/.agents/mcp_config.json` with the
absolute path to the intended file. For `ambiguous`, select the exact entry with `--server`. If the
configured launch differs from the running server, check for a name collision across personal,
workspace and plugin settings. Check **MCP Servers** or the CLI's `/mcp` panel for connection and
tool visibility. A [file inspection](../reference/antigravity.md) cannot verify either.

## 8. Check a Cursor file

Use `--platform cursor --client-config /example/dashboard/.cursor/mcp.json` with the absolute path
to the intended file. If [Cursor inspection](../reference/cursor.md) reports `unknown`, check for
`envFile` or substitutions such as `${workspaceFolder}`. Lore cannot verify the expanded launch.
Check **Customize > MCPs** with the intended folder selected to confirm enablement and connection.

## 9. Check a VS Code file

Use `--platform vscode --client-config /example/dashboard/.mcp.json` with the absolute path to one
[VS Code MCP file](../reference/vscode.md). For `invalid`, check for mixed `mcpServers` and
`servers` keys or comments in portable JSON. For `unknown`, check for variable references or
`envFile`. In **MCP: List Servers**, check the intended session, execution host and enabled tools.
An editor entry may be forwarded to Copilot with different settings.

See the [CLI reference](../reference/cli.md) for exit codes. When reporting a problem, share only
the failing check, software versions and a synthetic reproduction.
