# Inspect a Cursor MCP registration

**Implemented (local pre-1.0).** Use `status` or `doctor` to check one Cursor `mcp.json` file.
Supply the absolute path to a project file (`.cursor/mcp.json`) or a personal file
(`~/.cursor/mcp.json`). Lore reads only the file you name. It does not start Cursor, run a
configured command, contact a remote service or edit settings.

## Check a launch

Substitute the path and name of an existing registration. See the
[MCP walkthrough](../guides/local-mcp-server.md) for how to find the executable and server paths.

```sh
lore status --platform cursor \
  --client-config "$HOME/Code/project-2/dashboard/.cursor/mcp.json" --server lore
```

This synthetic file assumes a Lore checkout at `/example-user/Code/lore`:

```json
{
	"mcpServers": {
		"lore": {
			"type": "stdio",
			"command": "node",
			"args": [
				"/example-user/Code/lore/src/mcp/server.ts",
				"--workspace",
				"/example-user/Code/project-2/dashboard"
			]
		}
	}
}
```

Expect `configured`, a configured mode of `read-only` and `MCP probe: untested`. Cursor's active
workspace, available tools and connection remain `unknown`. The file cannot confirm whether Cursor
enabled this registration or loaded a different one.

To compare the launch with a fresh read-only probe, add
`--workspace "$HOME/Code/project-2/dashboard"` to `status` for a
[linked checkout](../guides/workspace-selection.md). Alternatively, use `status --project ID` or
supply `--config PATH` with an optional `--root PATH` to either command. Lore compares literal
workspace arguments or policy and root paths. A named project supplies both stored paths. A launch
requesting `--read-write` cannot change probe access.

## What Lore recognizes

- Supply a regular file without a final symlink. Use strict UTF-8 JSON up to 1 MiB and 64 nesting
  levels. Duplicate keys, comments and trailing commas are invalid. The top level accepts
  `mcpServers` and an optional string `$schema`.
- `--server` selects an exact, nonblank name. Without it, candidates are entries named `lore`,
  commands named `lore` or `lore-mcp`, or entries whose first argument is an absolute path ending in
  `/src/mcp/server.ts` or `/src/mcp/server.js`. If several qualify, select one with `--server`.
- A local entry can omit `type` or specify `"stdio"`. Use `node` or the running Node executable as
  `command`. The `args` string array must start with **this installation's** server entrypoint
  (`src/mcp/server.js` from npm via `realpathSync`, or this checkout's absolute
  [server entrypoint](../../../src/mcp/server.ts)), followed by
  [valid launch arguments](../guides/local-mcp-server.md).
- Optional `env` is a string map. `envFile` must be a nonblank path string. Lore never opens that
  path, expands `${workspaceFolder}`, `${env:NAME}` or other substitutions, or passes Cursor's
  environment to the probe.

## Interpret the result

A missing file or candidate, ambiguous selection, invalid entry or `unknown` registration fails the
check. Lore warns about an unknown connection or different probe arguments. See
[CLI exit codes](cli.md#results-and-exit-status).

- For `invalid`, check field types, unsupported local fields and conflicting transports. A URL entry
  cannot also specify `command`, `args`, `env`, `envFile` or `type: "stdio"`.
- For `unknown`, check permissions and whether the entry depends on `envFile`, substitutions, a
  wrapper or a remote `url`. Lore withholds mode and binding for unverifiable launches. Keep secrets
  in their existing storage.
- To check the running client, select the intended folder in **Customize > MCPs**. Lore does not
  merge personal, project, team, plugin or extension registrations. Neither client stdin flag is
  supported. See
  [installation prerequisites](client-compatibility.md#cursor-installation-prerequisites).
