# Control product telemetry

Lore sends product usage events to PostHog by default when it has a valid project token. An npm
package can include that token. To opt out before running any Lore command, set
`export POSTHOG_TELEMETRY=0` in your shell. To save the choice across sessions, run:

```sh
lore telemetry disable
lore telemetry status
```

Both commands work before `lore init`. The telemetry commands and their help pages send no events.
The preference applies across projects and terminal sessions. **Restart running MCP servers and TUI
sessions** so they pick up the change.

## Check your settings

`lore telemetry status` shows what a new process would do in the current environment and why. For
example, with a valid project token and no environment override, after opting out you'll see:

```text
Telemetry: disabled (saved preference)
Saved preference: disabled
```

To allow collection again, run `lore telemetry enable`. If the status still says `disabled`, check
the reason on the first line. Enabling telemetry does not add a missing token or change your shell
settings.

## Override the preference

To opt out for one command or for the rest of a shell session:

```sh
POSTHOG_TELEMETRY=0 lore skill list
export POSTHOG_TELEMETRY=0
```

Run `unset POSTHOG_TELEMETRY` to use your saved preference again. The rules, in order, are:

1. `DO_NOT_TRACK=1` always disables collection. Lore also disables it under Vitest.
2. `POSTHOG_TELEMETRY=1` overrides a saved opt-out for processes that inherit it. Any other explicit
   value, including `0` or an empty string, disables collection.
3. Without an override, Lore uses your saved preference. If you have never saved one, the default is
   enabled.

All cases require a valid US PostHog project token and safe preference storage. An npm release can
include a public token. Source checkouts need `POSTHOG_PROJECT_TOKEN`. Setting this variable
overrides the packaged destination. An empty or invalid value stops collection.

An editor may launch [MCP](local-mcp-server.md) with a different home or environment from your
terminal. Check its launch settings if the two disagree. To disable telemetry for that server, set
`POSTHOG_TELEMETRY=0` in its launch environment and restart it. The [TUI](charm-tui.md) passes its
environment to the CLI and MCP processes it starts.

## Where Lore saves the choice

`disable` and `enable` store only `disabled` or `enabled` in `$XDG_CONFIG_HOME/lore/telemetry`, or
`~/.config/lore/telemetry` when `XDG_CONFIG_HOME` is unset or empty. The file is separate from
`projects.json`. A project policy or MCP request cannot change the setting.

If Lore cannot safely read the preference, it skips collection. If a telemetry command fails, set
`POSTHOG_TELEMETRY=0` while you check
[storage permissions](../reference/registry.md#storage-requirements) and
[writer locks](registry-recovery.md). The directory must be private (`0700`) and the file must be a
regular file you own (`0600`), without links. Older versions that predate these commands ignore the
file. Use the environment opt-out with those versions.

## What Lore sends

These events help maintainers see which features people use, where onboarding fails and which
operations are slow. Each event includes its name, a timestamp, a random ID for the current process,
`lore_version`, `os`, `arch` and `interface` (`cli`, `mcp` or `tui`). The ID changes with each
process. Counts describe activity, not unique developers or installations.

| Event                      | When it happens                                | Additional fields                                               |
| -------------------------- | ---------------------------------------------- | --------------------------------------------------------------- |
| `lore_command_executed`    | A parsed CLI command finishes                  | `command`, optional `action`, `outcome`, `duration_ms`          |
| `lore_project_registered`  | A new project is registered                    | None                                                            |
| `lore_repository_linked`   | One operation adds one or more links           | None                                                            |
| `lore_mcp_session_started` | The server first initializes successfully      | `client` (recognized label or `other`)                          |
| `lore_mcp_tool_called`     | A known tool returns, including errors         | `tool`, `outcome`, `duration_ms`                                |
| `lore_tui_launched`        | The TUI returns to its launcher                | `mode` (`browse` or `onboard`)                                  |
| `lore_skill_used`          | A skill, template or MCP prompt succeeds       | `skill` (built-in name)                                         |
| `lore_operation_failed`    | A command, tool, prompt or internal step fails | `category` (`usage`, `command`, `tool`, `prompt` or `internal`) |

A TUI session can also generate CLI and MCP events. A failed operation can produce both a `failure`
outcome and a separate failure category.

## Privacy and offline use

Lore excludes raw arguments, searches, file paths, project names, document contents, prompt text,
results and error messages. It sets `$process_person_profile` to `false` and `$geoip_disable` to
`true`. PostHog receives the connection's source IP. Lore's project discards it before storing new
events. If you supply another project's token, that project's IP settings apply.

Lore sends batches of up to 32 events to `https://us.i.posthog.com/batch/` after one second or on
shutdown. Each request has a 500 ms deadline. Lore drops excess events and failed batches without
retrying. It stores no tracking ID or event queue on disk. You can use Lore offline.
