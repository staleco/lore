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

Commands run without prompts. Registry commands manage local mappings. Client changes require
explicit consent.

## Client commands

| Command                    | Behavior                                                              |
| -------------------------- | --------------------------------------------------------------------- |
| `install opencode`         | Preview a global, location-aware read-only plugin.                    |
| `install opencode --apply` | Reserved. Exits `1` without writing until client verification passes. |
| `restore opencode`         | Preview removal of an unchanged, owned installation.                  |
| `restore opencode --apply` | Remove the owned plugin and receipt, or succeed if already absent.    |

Use an initialized registry and an existing OpenCode configuration directory under the same
configuration base. A conflict exits `1`. Other platforms, extra options and duplicate flags exit
`2`. No client command reads stdin, runs the client or edits JSONC. See the
[adapter guide](../guides/opencode-adapter.md) and [support status](client-compatibility.md).

## Registry commands

| Command                                                     | Behavior                                                                            |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `init`                                                      | Create private storage and an empty registry if missing. Validate an existing file. |
| `project add ID --config PATH [--root PATH] [--read-write]` | Register a verified policy and its canonical documentation root.                    |
| `project list`                                              | List IDs, registered modes and repository counts, including offline projects.       |
| `project show ID`                                           | Display only that project's stored settings and local paths.                        |
| `link ID --repo PATH`                                       | Associate an explicit, existing directory with a verified project.                  |
| `unlink --repo PATH`                                        | Remove only one mapping, including a missing directory by its exact stored path.    |

Use absolute paths and a 1–64 character ID with lowercase ASCII letters, digits and internal
hyphens. Only `init` creates a missing registry. `project add` defaults to read-only; `--read-write`
records a developer preference for the project. It cannot enable probe writes or change an MCP
session. `link` and `unlink` resolve aliases without looking for an enclosing repository. Both
reject a stored path that now resolves elsewhere. See [recovery](../guides/registry-recovery.md).

Repeating an identical operation or unlinking an absent mapping succeeds without rewriting the
registry. Reusing an ID with changed settings, registering the same policy twice under different IDs
or linking a directory to a different project fails with exit `1`. Inspect the stored state before
retrying. See [project management](../guides/manage-projects.md) and the
[registry reference](registry.md).

## Diagnostic options

| Option                        | Effect                                                                                        |
| ----------------------------- | --------------------------------------------------------------------------------------------- |
| `--config PATH`               | Verify one absolute path to a project policy and start an independent read-only MCP probe.    |
| `--root PATH`                 | Require the absolute directory to match the policy's canonical root. Requires `--config`.     |
| `--project ID`                | `status` only. Check one registered binding. Mutually exclusive with `--config` and `--root`. |
| `--workspace PATH`            | `status` only. Select a linked project from an absolute directory.                            |
| `--platform opencode`         | Inspect [OpenCode V2 settings](opencode.md).                                                  |
| `--platform codex`            | Inspect a [Codex CLI registration](codex.md). Requires `--client-registration-stdin`.         |
| `--platform claude-code`      | Inspect a [Claude Code MCP file](claude-code.md). Requires `--client-config`.                 |
| `--platform antigravity`      | Inspect an [Antigravity MCP file](antigravity.md). Requires `--client-config`.                |
| `--platform cursor`           | Inspect a [Cursor MCP file](cursor.md). Requires `--client-config`.                           |
| `--platform vscode`           | Inspect a [VS Code MCP file](vscode.md) and report its format. Requires `--client-config`.    |
| `--client-registration-stdin` | Read one Codex `mcp get NAME --json` export from stdin through EOF.                           |
| `--client-config PATH`        | Absolute JSON path. OpenCode and editor-managed VS Code files also accept JSONC.              |
| `--server NAME`               | Select a registration or check the supplied Codex name. Matching is exact.                    |
| `--client-status-stdin`       | Read one Claude Code `system/init` event or OpenCode status snapshot through EOF.             |

Codex requires `--client-registration-stdin` and rejects `--client-config`. Only Claude Code and
OpenCode accept `--client-status-stdin`. Antigravity, Cursor and VS Code reject both stdin flags.
`--server` requires a platform and a nonblank name. Use `--option value` or `--option=value`.
Duplicate options, missing values, unknown flags and extra positional arguments are usage errors.
Diagnostics do not accept access flags.

Use a [JSON policy](../architecture/configuration.md#example-policy) outside the documentation tree.
Diagnostics check for a regular policy file of at most 1 MiB before binding. Relative `docsRoot`
values resolve from the canonical policy file. A missing or conflicting root prevents the probe.
Choose at most one of `--config`, `--project` and `--workspace`. Without a selector, the binding is
`unspecified` and the probe is `untested`, even when an inspected registration specifies a policy.
`pnpm lore status --project atlas` rechecks the stored policy and root. If either is unavailable or
has changed location, the command exits `1` without a probe. It can also inspect one client. The
stored preference, client command arguments and observed probe access are separate facts.

`pnpm lore status --workspace /example/dashboard/src` checks a linked checkout or nested directory
using the [resolution rules](../architecture/configuration.md#resolution-contract). Relative paths,
`..` or `.git` components and mixed selectors are usage errors. Missing directories, ambiguous links
and failed verification exit `1` without probing or reporting an inferred ID. A successful binding
reports the project ID and registered mode. The probe itself is always read-only. See
[workspace troubleshooting](../guides/workspace-selection.md#resolve-a-failure).

## Results and exit status

The CLI writes human-readable reports to stdout and recovery guidance to stderr. Only
`--client-status-stdin` and `--client-registration-stdin` consume stdin. There is no
machine-readable output contract.

| Code | Meaning                                                                                        |
| ---- | ---------------------------------------------------------------------------------------------- |
| `0`  | Completed without failures. Warnings can include an unspecified project or unknown connection. |
| `1`  | Operational failure or failed check. Any completed checks remain visible in the report.        |
| `2`  | Invalid command or options. Usage guidance goes to stderr before any target inspection.        |

For example, `pnpm lore status --root /example/atlas/docs` exits `2`. Supply `--config` as well to
assert that root. A valid probe reports `MCP probe: available`, five tools and
`Probe mode: read-only`. An observed version mismatch fails the command even if the process
responded. See [troubleshooting](../guides/troubleshooting.md) for partial results and timeouts.
