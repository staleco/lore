# Inspect a VS Code MCP registration

**Implemented (local pre-1.0).** Run `status` or `doctor` with the absolute path to one existing
file. Lore identifies the format from the top-level collection, even if the file has been renamed.
It never merges settings, starts VS Code, executes configured commands or changes the file.

| Reported format  | Collection   | Typical locations                                               | Syntax     |
| ---------------- | ------------ | --------------------------------------------------------------- | ---------- |
| `portable`       | `mcpServers` | Workspace `.mcp.json` or Copilot `~/.copilot/mcp-config.json`   | JSON       |
| `editor-managed` | `servers`    | Workspace `.vscode/mcp.json` or the active profile's `mcp.json` | JSON/JSONC |

## Check a launch

For example, inspect a portable file and compare it with a fresh read-only probe of a
[linked checkout](../guides/workspace-selection.md):

```sh
lore status --platform vscode \
  --client-config "$HOME/Code/project-2/dashboard/.mcp.json" --server lore \
  --workspace "$HOME/Code/project-2/dashboard"
```

This synthetic file assumes a Lore checkout at `/example-user/Code/lore`. Use the
[MCP walkthrough](../guides/local-mcp-server.md) to find your actual paths:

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
			],
			"tools": ["*"]
		}
	}
}
```

Expect `portable`, `configured`, `read-only` and `same arguments`. The probe should report five
tools. The client's workspace, effective tools and connection remain `unknown`. A tool filter in the
file cannot confirm which tools a session exposes.

To inspect an editor file alone, run:

```sh
lore doctor --platform vscode \
  --client-config "$HOME/Code/project-2/dashboard/.vscode/mcp.json" --server lore
```

The equivalent editor-managed file uses `servers` without the portable `tools` field:

```json
{
	"servers": {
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

Expect `editor-managed` and `configured`. Without a separate
[CLI selector](cli.md#diagnostic-options), the probe is `untested`. Neither `cwd` nor the launch
arguments select a project. Even a configured `--read-write` launch cannot enable writes in a probe.

## What Lore recognizes

- Supply a regular UTF-8 file of at most 1 MiB with at most 64 nesting levels. Lore rejects final
  symlinks, duplicate keys and mixed collections. Both formats allow a string `$schema`. Only the
  editor format permits comments and trailing commas.
- `--server` selects an exact, nonblank name. Without it, candidates are entries named `lore`,
  commands named `lore` or `lore-mcp`, or entries with an absolute first argument ending in
  `/src/mcp/server.ts` or `/src/mcp/server.js`. Use `--server` if several qualify. Neither client
  stdin flag is supported.
- Use `type: "stdio"` and `command` set to `node` or the running Node executable. Lore also
  recognizes implied stdio and the portable legacy `local` alias. The string array `args` must start
  with **this installation's** server entrypoint (`src/mcp/server.js` from npm via `realpathSync`,
  or this checkout's absolute [entrypoint](../../../src/mcp/server.ts)), followed by
  [valid launch arguments](../guides/local-mcp-server.md). Optional `cwd` is a nonblank string.
- Portable entries accept string `env` values and a `tools` array of nonblank names. Editor entries
  allow string, finite number or null `env` values, a nonblank `envFile` path, `dev` settings,
  `sandboxEnabled` and `sandbox` rules. Only server-level sandbox rules can grant access. Lore
  checks editor `inputs` declarations without prompting or running input commands.

## Interpret the result

Missing, ambiguous, invalid or unverifiable registrations fail the check. A successful independent
probe remains visible. An unknown connection or different launch arguments produce warnings. See
[CLI streams and exit codes](cli.md#results-and-exit-status).

- For `invalid`, check for fields from the other format, a URL combined with a local command, or
  malformed launch arguments. Inspect each file separately.
- For `unknown`, check permissions, wrappers, remote URLs, `envFile` or substitutions such as
  `${NAME}`, `${env:NAME}`, `${input:id}` and `${workspaceFolder}`. Lore never expands variables or
  reads referenced files. It withholds mode and binding when it cannot verify the launch.
- Check **MCP: List Servers** in the intended session. A forwarded editor definition can run in a
  different process with different settings. See
  [installation prerequisites](client-compatibility.md#vs-code-installation-prerequisites).
