# Inspect a Claude Code MCP configuration

**Implemented (local pre-1.0).** `status` and `doctor` inspect one explicitly named JSON file. Use
an existing `.mcp.json` or a standalone configuration intended for Claude Code's `--mcp-config`.
Lore does not search for settings, run Claude Code, launch configured commands or change files.

## Check a launch

Use the
[two standalone example files](../guides/local-mcp-server.md#two-standalone-claude-code-files).
Compare Project 1's file with its frontend workspace:

```sh
lore status --platform claude-code \
  --client-config "$HOME/lore-mcp-examples/project-1.json" \
  --server lore --workspace "$HOME/Code/project-1/frontend"
```

`--client-config` is required. `--server` is optional and matches one exact, nonblank name. The
optional `--workspace` selects an independent read-only probe. `status` can instead take
`--project`; either command can take `--config` with an optional `--root`. Without a selector expect
an unspecified binding and an untested probe, even when the file contains a valid workspace.

This equivalent example uses `node` on the client's `PATH` and an explicit `stdio` type. Replace
`/example-user` with your home path:

```json
{
	"mcpServers": {
		"lore": {
			"type": "stdio",
			"command": "node",
			"args": [
				"/example-user/Code/lore/src/mcp/server.ts",
				"--workspace",
				"/example-user/Code/project-1/frontend"
			]
		}
	}
}
```

With the example paths, expect `configured`, `read-only` and `same arguments`. The comparison uses
literal workspace paths, or policy and root paths including any omitted root. A named project
supplies both stored paths. `--read-write` describes requested access only.

## File and registration checks

Use a regular file with no symlink at the final path. The file and optional stdin event each accept
one strict UTF-8 JSON object up to 1 MiB and 64 nesting levels. Duplicate keys, comments and
trailing commas are invalid.

- Supply a top-level `mcpServers` map with an optional string `$schema`. Do not supply the private
  `~/.claude.json` settings hierarchy. Lore inspects just the selected entry.
- Without `--server`, candidates are a `lore` name, a `lore` or `lore-mcp` command or an absolute
  first argument ending in `/src/mcp/server.ts` or `/src/mcp/server.js`. Multiple candidates are
  `ambiguous`. Select one by name.
- Omitted `type` means `stdio`. Recognition requires `node` or the running Node executable, followed
  in `args` by **this installation's** server entrypoint (`src/mcp/server.js` from npm via
  `realpathSync`, or this checkout's absolute [MCP entrypoint](../../../src/mcp/server.ts)) and
  [valid launch options](../guides/local-mcp-server.md). Optional fields are a string map `env` and
  a positive integer `timeout` in milliseconds. Extra stdio fields are invalid.
- Other transports, wrappers, other entrypoints (including bare `lore-mcp`) and `${VAR}` or
  `${VAR:-default}` substitutions in the command, arguments or environment. Lore never expands
  variables or passes the configured environment to the probe.

A missing file or selected name, ambiguous selection, invalid data or unverifiable launch fails the
check. Compare file permissions, the selected name and the literal launch before retrying. Different
probe selectors produce a warning. See [exit codes](cli.md#results-and-exit-status).

## Connection evidence

Add `--client-status-stdin` to supply a single Claude Code `system/init` event through EOF within
five seconds. Supply only the initialization event, not a transcript or `claude mcp list` text. For
example, using the synthetic file above:

```sh
printf '%s\n' '{"type":"system","subtype":"init","mcp_servers":[{"name":"lore","status":"connected"}]}' |
  lore doctor --platform claude-code \
    --client-config "$HOME/lore-mcp-examples/project-1.json" --client-status-stdin
```

Lore checks `type`, `subtype` and the `mcp_servers` array. Each entry needs a unique nonblank
`name`, a nonblank string `status` and, if present, a string `source`. Other event fields are
ignored. Only a recognized registration can match a name.

| Matching status                                             | Connection at initialization |
| ----------------------------------------------------------- | ---------------------------- |
| `connected`                                                 | `connected`                  |
| `failed`, `needs-auth`, `disabled`                          | `disconnected`               |
| `pending`, unfamiliar status, no match or no event supplied | `unknown`                    |

Malformed, duplicate, oversized or incomplete input fails the snapshot check. The file result
remains visible. A disconnected or unknown connection alone is a warning. Initialization can precede
connection; check `/mcp` in the intended session for current status.

## Scope and limits

For the same name, Claude Code uses the entire local entry before a project entry in `.mcp.json`,
then a user-wide entry. Managed policy can override or block a definition. A project entry can also
await approval. `configured` means Lore recognized the launch in this file.

Even a connected name cannot confirm the effective definition, workspace, access mode or server
identity. Neither event `cwd` nor `CLAUDE_PROJECT_DIR` selects a project for Lore. Claude Code sets
that variable for the spawned server, so it may be unavailable when Claude Code expands arguments in
`.mcp.json`. See
[installation prerequisites](client-compatibility.md#claude-code-installation-prerequisites).
