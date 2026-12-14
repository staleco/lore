# Lore CLI

**Implemented, unreleased.** Use Node.js 24 and the [pinned pnpm](../../package.json). From the
checkout root, run `pnpm lore` followed by the command. For direct execution from any directory, use
`node /absolute/path/to/lore/src/cli/main.ts` instead of `pnpm lore`.

```sh
pnpm lore version
pnpm lore status
pnpm lore status --platform opencode
pnpm lore doctor --config /absolute/path/to/atlas/lore.config.json
```

## Commands

- `version` or `--version` prints `lore` and the package version, for example `lore 0.0.0`.
- `status` reports the running Node version, availability of this checkout's MCP entrypoint and
  evidence for the requested checks. With no options it inspects only the local installation.
- `doctor` runs the same checks and adds individual `PASS`, `WARN` and `FAIL` results and totals.
- `help`, `--help` or no arguments prints usage.

Only `status` and `doctor` accept options. Both run without prompts or confirmation. They leave
project documents, client settings and existing sessions untouched.

## Options

| Option                  | Effect                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------ |
| `--config PATH`         | Verify one absolute path to a project policy and start an independent read-only MCP probe. |
| `--root PATH`           | Require the absolute directory to match the policy's canonical root. Requires `--config`.  |
| `--platform opencode`   | Inspect [OpenCode V2 settings](opencode.md). This is the only supported platform.          |
| `--client-config PATH`  | Inspect one absolute client file instead of checking global settings.                      |
| `--server NAME`         | Select one registration by exact, nonblank name in the inspected file.                     |
| `--client-status-stdin` | Read one OpenCode status snapshot from stdin through EOF.                                  |

The last three options require `--platform opencode`. Supply a value as `--option value` or
`--option=value`. Duplicate options, missing values, unknown flags and extra positional arguments
are usage errors. Access flags belong to the [MCP server](../guides/local-mcp-server.md) only.

Use a [JSON policy](../architecture/configuration.md#example-policy) outside the documentation tree.
Diagnostics check for a regular policy file of at most 1 MiB before binding. Relative `docsRoot`
values resolve from the canonical policy file. A missing or conflicting root prevents the probe.
Without `--config`, the binding is `unspecified` and the probe is `untested`, even when an inspected
registration specifies a policy.

## Results and exit status

The CLI writes human-readable reports to stdout and recovery guidance to stderr. Only
`--client-status-stdin` consumes stdin. There is no machine-readable output contract.

| Code | Meaning                                                                                        |
| ---- | ---------------------------------------------------------------------------------------------- |
| `0`  | Completed without failures. Warnings can include an unspecified project or unknown connection. |
| `1`  | Operational failure or failed check. Any completed checks remain visible in the report.        |
| `2`  | Invalid command or options. Usage guidance goes to stderr before any target inspection.        |

For example, `pnpm lore status --root /example/atlas/docs` exits `2`. Supply `--config` as well to
assert that root. A valid probe reports `MCP probe: available`, five tools and
`Probe mode: read-only`. An observed version mismatch fails the command even if the process
responded. See [troubleshooting](../guides/troubleshooting.md) for partial results and timeouts.
