# OpenCode V2 inspection

**Implemented (local pre-1.0).** Use [CLI diagnostics](cli.md) to inspect a developer-owned
registration. Inspection reads local data only. It does not start OpenCode, contact an API, execute
registered commands, expand substitutions or edit settings.

For automatic selection, follow the [plugin guide](../guides/opencode-adapter.md) (checkout only).
The static example here is for inspecting an existing configuration, not an extra step for plugin
users.

```sh
lore status --platform opencode
lore doctor --platform opencode --client-config /example/opencode.jsonc --server project-1
```

## Registration scope

By default Lore checks `opencode/opencode.json` and `opencode/opencode.jsonc` under the absolute
`XDG_CONFIG_HOME` or, if unset or empty, `~/.config`. If both files are present, select one with
`--client-config`. That option inspects only the specified file. Global reports identify the
selected filename; explicit paths are omitted.

This is a single-file observation. Project, managed and other settings can replace the same
registration. Lore does not walk workspaces or compute OpenCode's effective configuration. A
`missing` result applies only to the inspected scope.

Global diagnostics also inspect the [candidate plugin](../guides/opencode-adapter.md) on disk. The
adapter can be `installed`, `absent`, `conflict` or `unknown`. Restoration can be `eligible`,
`unnecessary`, `blocked` or `unknown`. A conflict fails the check. Missing storage or unavailable
evidence does not establish that an adapter is absent. `--client-config` skips this global check.

The file must be a regular file, not a symlink at the final path. Lore accepts UTF-8 JSON with
optional `//` and `/* … */` comments and trailing commas. Both configuration and stdin are limited
to 1 MiB each and 64 nesting levels. Duplicate object keys are rejected.

This synthetic file illustrates a fixed Project 1 launch. A fixed entry keeps serving the same
workspace even if a client opens another folder.

```json
{
	"$schema": "https://opencode.ai/config.json",
	"mcp": {
		"servers": {
			"project-1": {
				"type": "local",
				"command": [
					"node",
					"/example-user/Code/lore/src/mcp/server.ts",
					"--workspace",
					"/example-user/Code/project-1/frontend"
				]
			}
		}
	}
}
```

Recognition requires `node` or the CLI's exact Node executable path, the absolute path to **this
installation's** server entrypoint (`src/mcp/server.js` from npm via `realpathSync`, or this
checkout's [server](../../../src/mcp/server.ts)) and valid
[launch options](../guides/local-mcp-server.md). The example assumes Lore resides at
`/example-user/Code/lore`. The configured mode defaults to `read-only`; `--read-write` changes only
the reported registration mode. `disabled: true` yields `disabled`. The comparison with `--config`
and `--root` uses literal path arguments. Different spellings may refer to the same directory. Lore
never opens a policy just because it occurs in client settings. A `--workspace` command is compared
literally with a supplied `status --workspace` selector. With `--expect-binding`, the comparison
returns `unknown` even for the same path. Inspection never resolves the configured workspace or
treats the snapshot directory as a selector. A configured `--read-write` argument does not establish
that the registry permits writes.

Without `--server`, Lore considers a `lore` label, an activation name (including punctuation that
normalizes to the separator), a `lore` or `lore-mcp` command or an absolute script ending in
`/src/mcp/server.ts` or `/src/mcp/server.js` as a candidate. Multiple candidates are `ambiguous`. A
familiar label alone cannot establish a match. Wrappers, other entrypoints (including bare
`lore-mcp`) and unresolved command substitutions can yield `unknown`. Malformed registration data
yields `invalid`. Missing, ambiguous, invalid or unverifiable requested registrations fail the
check. A disabled registration is a warning. When an owned adapter is present and there is no static
candidate, the default, `--server lore` and exact activation checks report the plugin's location
registration as `unknown`. A missing static entry is then expected.

## Connection evidence

For the [plugin preview](../architecture/client-integrations.md#opencode-session-checks), supply
`--server` with the exact current activation name (`lore_` and 32 lowercase hexadecimal digits)
alongside the snapshot. The default and `--server lore` cannot match a dynamic connection. A
different activation or a competing reserved name in the snapshot leaves it `unknown`. Names are
omitted from reports. Even an exact match could describe an old snapshot. It cannot establish which
plugin supplied the registration or which conversation can use it.

Use `--client-status-stdin` with a current OpenCode V2 `GET /api/mcp` response from the intended
location. Supply one UTF-8 JSON object without comments and close stdin within five seconds. For
example, with the synthetic registration above:

```sh
printf '%s\n' '{"location":{"directory":"/example-user/Code/project-1/frontend"},"data":[{"name":"project-1","status":{"status":"connected"}}]}' |
  lore status --platform opencode --client-config /example/opencode.jsonc --server project-1 --client-status-stdin
```

`location.directory` must be absolute. Each `data` entry has a unique nonempty `name`, a `status`
object and optional string `title` and `integrationID` fields. Extra fields are rejected.

| Matching `status.status`                         | Reported connection |
| ------------------------------------------------ | ------------------- |
| `connected`                                      | `connected`         |
| `disabled`, `failed` or `needs_auth`             | `disconnected`      |
| `pending`, missing match or no supplied snapshot | `unknown`           |

`failed` and `needs_auth` require a string `error` inside `status`; Lore discards the text.
Malformed, oversized or incomplete input fails the check and leaves the connection `unknown`. A
disconnected or unknown connection by itself is a warning.

The result describes the matching name in the supplied snapshot. Lore cannot verify its freshness,
the effective command, the active policy or the active access mode. Check `/mcps` in the intended
OpenCode location when investigating a live connection. A
[new probe](../architecture/diagnostics.md) is independent of that connection.
