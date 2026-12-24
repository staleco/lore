# Inspect an Antigravity MCP configuration

**Implemented (local pre-1.0).** `status` and `doctor` inspect a single `mcp_config.json` file in
the format shared by the Antigravity App, IDE and CLI. Lore reads only the file you name. It never
runs a configured command, starts Antigravity or edits settings.

## Check a registration

Substitute an existing file's absolute path. See the
[MCP walkthrough](../guides/local-mcp-server.md) for the example folder layout.

```sh
lore status --platform antigravity \
  --client-config "$HOME/Code/project-2/dashboard/.agents/mcp_config.json" --server lore
```

This synthetic example assumes Lore is checked out at `/example-user/Code/lore`:

```json
{
	"mcpServers": {
		"lore": {
			"command": "node",
			"args": [
				"/example-user/Code/lore/src/mcp/server.ts",
				"--workspace",
				"/example-user/Code/project-2/dashboard"
			],
			"disabled": false,
			"enabledTools": ["describe_docs", "search_docs", "read_doc"]
		}
	}
}
```

Expect `configured`, a configured mode of `read-only` and `MCP probe: untested`. The client
workspace, available tools and connection are `unknown`. A file cannot confirm a running session.
`--read-write` in a launch describes requested access only.

To compare a launch with a fresh read-only probe, add `--workspace "$HOME/Code/project-2/dashboard"`
for a linked checkout. `status` also accepts `--project` instead. Either command accepts `--config`
with an optional `--root`. Choose one selector. Lore compares literal workspace arguments or policy
and root arguments, including any omitted root. A named project supplies both stored paths. Neither
the file location nor `cwd` selects a project.

## What Lore recognizes

- Supply a regular file with no final symlink. Use strict UTF-8 JSON up to 1 MiB and 64 nesting
  levels, without comments, duplicate keys or trailing commas. The top level accepts `mcpServers`
  and an optional string `$schema`.
- `--server` selects an exact, nonblank name. Without it, Lore looks for entries named `lore`,
  commands named `lore` or `lore-mcp`, or absolute first arguments ending in `/src/mcp/server.ts` or
  `/src/mcp/server.js`. If several qualify, use `--server` to resolve the ambiguity.
- A recognized entry uses `command` set to `node` or the running Node executable. The string array
  `args` starts with **this installation's** server entrypoint (`src/mcp/server.js` from npm via
  `realpathSync`, or this checkout's absolute [server entrypoint](../../../src/mcp/server.ts))
  followed by [valid launch options](../guides/local-mcp-server.md).
- Optional `env` is a string map, `cwd` a nonblank string and `disabled` a boolean. An integer
  `timeoutSeconds` can be positive, zero (client defaults) or negative (unlimited). These settings
  never change the probe's environment, timeout or access.
- `enabledTools` and `disabledTools` accept arrays of nonblank names. Each `tools` entry can specify
  boolean `eager` and `background` set to `off` or `always`. Lore checks their shape. The probe
  reports its own read-only catalog independently of these settings.

## Results and recovery

`disabled` is a warning, as are differing launch arguments and an unknown connection. A missing file
or candidate, ambiguous selection, invalid data or an unrecognized launch fails the check. See
[CLI exit codes](cli.md#results-and-exit-status).

- For `invalid`, check field types and spelling. A local entry uses `command` without `serverUrl`,
  `url` or a `type` field. Use `timeoutSeconds` rather than Claude Code's `timeout`.
- For `unknown`, check permissions and the direct Node launch. Remote `serverUrl` or `url` entries,
  wrappers, plugin `variables` and `${...}` substitutions in launch fields cannot be verified. Lore
  never expands variables or contacts remote servers.

## Scope and connection

Antigravity can load personal (`~/.gemini/config/mcp_config.json`), workspace
(`.agents/mcp_config.json`) and plugin definitions. The App and CLI can include several folders and
discover settings in parent directories. In the CLI an already running server can keep a conflicting
name. Lore does not merge files, resolve plugin names or choose a winning definition.

Check **MCP Servers** in the intended App or IDE session, or `/mcp` in the CLI. `agy mcp list`
provides a human-readable listing. A headless `init` tool list or cached schema does not identify a
connected server. Both client stdin flags are unsupported. See
[installation prerequisites](client-compatibility.md#antigravity-installation-prerequisites).
