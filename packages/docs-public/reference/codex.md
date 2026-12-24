# Inspect a Codex registration

**Implemented (local pre-1.0).** `status` and `doctor` can inspect one supplied Codex CLI
registration. Lore reads stdin, never starts Codex and makes no changes to client settings.

## Compare an existing registration

With a Codex CLI that supports `mcp get NAME --json`, export from the intended project context. For
example, from a linked checkout with a registration named `lore`, substitute absolute paths:

```sh
codex mcp get lore --json |
  lore status --platform codex \
    --client-registration-stdin --server lore --workspace "$HOME/Code/project-2/dashboard"
```

The export can contain credentials. Pipe it directly and keep it out of logs. The optional
`--server` checks the exact, nonblank name. Without it, Lore inspects the single supplied object
regardless of its label. Both `--platform codex` and `--client-registration-stdin` are required.
Codex inspection rejects `--client-config` and `--client-status-stdin`.

`--workspace` selects the project for a **new read-only probe**. `status` also accepts `--project`,
and either command accepts `--config` with optional `--root`. Choose at most one selector. Without
one, expect `Project binding: unspecified` and `MCP probe: untested` even for a recognized launch.

## Input and recognition

Supply one strict UTF-8 JSON object through EOF within five seconds, up to 1 MiB and 64 nesting
levels. Duplicate keys, comments, trailing commas, lists and extra objects are invalid. This
synthetic export assumes Lore is checked out at `/example-user/Code/lore`. It illustrates the output
of `codex mcp get`, not a configuration file. For the example folder layout, see the
[MCP walkthrough](../guides/local-mcp-server.md).

```json
{
	"name": "lore",
	"enabled": true,
	"transport": {
		"type": "stdio",
		"command": "node",
		"args": [
			"/example-user/Code/lore/src/mcp/server.ts",
			"--workspace",
			"/example-user/Code/project-2/dashboard"
		]
	}
}
```

The example should report `configured`, `read-only` and `same arguments` for the matching linked
workspace above. Lore requires a nonblank `name`, boolean `enabled` and `transport` object. For
`stdio`, `command` must be `node` or the exact running Node executable. `args` must be a string
array starting with **this installation's** server entrypoint (`src/mcp/server.js` from npm via
`realpathSync`, or this checkout's absolute [server path](../../../src/mcp/server.ts)), followed by
valid [server arguments](../guides/local-mcp-server.md). Bare `lore-mcp` launches report `unknown`.

The export may include `disabled_reason` (null, or a string only when disabled), `enabled_tools`,
`disabled_tools`, `startup_timeout_sec` and `tool_timeout_sec`. The stdio object may also contain
`env`, `env_vars` and `cwd`. Lore ignores tool, timeout and environment settings and the launch
directory. It rejects unfamiliar top-level or stdio fields. Only the project selectors are compared:
literal workspace paths, or policy and root paths including any omitted root. A named project
supplies both stored paths. `--read-write` describes a request, not effective access.

## Results and recovery

| Registration | Meaning and next step                                                                |
| ------------ | ------------------------------------------------------------------------------------ |
| `configured` | Recognized enabled launch. Compare the reported mode and arguments with your target. |
| `disabled`   | Recognized launch with `enabled: false`. Confirm the intended setting.               |
| `missing`    | The supplied name differs from `--server`. Check the requested export.               |
| `unknown`    | Unsupported transport, wrapper or other entrypoint. Check the actual command.        |
| `invalid`    | Check the export format, byte limit, deadline and launch arguments.                  |

An empty pipe is `invalid`, including when Codex failed to produce JSON. Check the producer's exit
status separately. `missing`, `unknown` and `invalid` fail the check. Disabled registrations and
differing selectors produce warnings. See [exit codes](cli.md#results-and-exit-status).

## Scope and limits

Codex user settings can be overridden by trusted project and subdirectory settings and command-line
options. The export cannot establish which layer supplied a setting, whether a session uses it or
which machine runs the command. Lore neither reads TOML nor uses the export to select a project.
`Client workspace` and `Client connection` remain `unknown`. Check `/mcp` in the intended session; a
cached catalog can be available before a server starts.

There is no Codex installation or restoration command. See the
[compatibility record](client-compatibility.md#codex-installation-prerequisites).
