# Try Lore with two disposable checkouts

Search for the same term in two terminals and read the same path. Atlas and Meridian should return
different text. An unlinked checkout should return no document. Use ordinary terminals and a trusted
Lore checkout with [Node.js 24.20.0](../../../.node-version). No installation is needed.

The fixture helper never starts OpenCode. The [OpenCode shell example](#opencode-shell-mode) is for
a separately authorized live exercise.

## Prepare the trial

In one interactive terminal at the Lore root, run:

```sh
node tests/verification/opencode/manual.ts --synthetic
```

The [helper](../../../tests/verification/opencode/manual.ts) creates two read-only registrations and
synthetic Markdown in a private temporary directory. It prints a name like
`lore-verification-AbC123`. Keep this terminal open. You have **15 minutes** to finish. The helper
keeps its cleanup inventory in memory.

## Search and read

Open two more terminals at the same Lore root on the same account. In **each**, replace the example
name with the one the helper printed. Run the lines in order. Stop if any command fails.

```sh
TRIAL_CLI="$PWD/src/cli/main.ts"
cd -P "${TMPDIR:-/tmp}/lore-verification-AbC123"
TRIAL_ROOT="$PWD"
TRIAL_HOME="$TRIAL_ROOT/home"
TRIAL_CONFIG="$TRIAL_HOME/.config"
```

`cd -P` resolves the physical temporary path on macOS. Use the same temporary base as the helper.
The configuration override below applies only to the individual Lore command. Do not export it or
substitute your own registry.

In the first reader terminal:

```sh
cd "$TRIAL_ROOT/atlas/src"
```

In the second:

```sh
cd "$TRIAL_ROOT/meridian/src"
```

Run both commands in each terminal. Alternate between terminals to check that the results continue
to match the checkout.

```sh
XDG_CONFIG_HOME="${TRIAL_CONFIG:?}" node "${TRIAL_CLI:?}" search only --workspace "$PWD"
XDG_CONFIG_HOME="${TRIAL_CONFIG:?}" node "${TRIAL_CLI:?}" read common.md --workspace "$PWD"
```

| Checkout | Search result                   | Read result     |
| -------- | ------------------------------- | --------------- |
| Atlas    | `common.md`, `1: atlas-only`    | `atlas-only`    |
| Meridian | `common.md`, `1: meridian-only` | `meridian-only` |

Each [document command](../reference/cli.md#document-commands) opens a new read-only session.
`"$PWD"` supplies the workspace explicitly. The `:?` checks stop the shell if either trial variable
is empty or unset.

## Check denied locations

In the Atlas terminal, try the unlinked checkout nested inside Atlas and then the unrelated one:

```sh
XDG_CONFIG_HOME="${TRIAL_CONFIG:?}" node "${TRIAL_CLI:?}" read common.md --workspace "$TRIAL_ROOT/atlas/src/nested"
XDG_CONFIG_HOME="${TRIAL_CONFIG:?}" node "${TRIAL_CLI:?}" read common.md --workspace "$TRIAL_ROOT/unlinked"
```

Both should exit `1` with `No project linked to this workspace.` on stderr and empty stdout. Leave
both unlinked. A missing registry error means the setup is wrong. Stop if you see any document
content or the wrong project's result.

## Finish and clean up

Close both reader terminals after the commands exit. In the helper terminal, type `done` and press
Enter. Expect `Synthetic fixtures removed.` and exit `0`. This confirms cleanup only. Check the
results yourself.

The helper rejects noninteractive use and other arguments with exit `2`. Setup failure, unexpected
input, interruption, timeout or failed cleanup exits `1`. Once the trial is open, losing the
terminal or missing the confirmation leaves the fixtures in place. Cleanup checks the original
directories, files and contents before removal. If anything changed, inspect that exact directory
privately and confirm ownership and reader closure before manual recovery. Never delete by prefix.
Starting the helper again creates a different trial.

## OpenCode shell mode

**Proposed, unverified.** OpenCode V2 [shell mode](https://opencode.ai/docs/cli/tui/#shell) runs a
command in the session directory and keeps its output in the conversation. Use only synthetic data
in fresh sessions. Removing the fixtures cannot erase history.

This step needs a separately authorized
[isolated client](../../../docs/plans/client-verification.md#disposable-harness-requirements). The
helper supplies neither a client sandbox nor permission to use the running workstation service. The
approved setup must supply `TRIAL_CLI` and `TRIAL_CONFIG` to the session shell and verify its
working directory. Variables set in a separate terminal may be unavailable. Stop if they are
missing.

In a fresh conversation for each checkout, type `!` at an empty prompt and enter the rest of each
line as a shell command:

```text
!XDG_CONFIG_HOME="${TRIAL_CONFIG:?}" node "${TRIAL_CLI:?}" search only --workspace "$PWD"
!XDG_CONFIG_HOME="${TRIAL_CONFIG:?}" node "${TRIAL_CLI:?}" read common.md --workspace "$PWD"
```

Compare the same results and verify denial in a fresh unlinked conversation. Finish the approved
client shutdown and restoration before confirming fixture cleanup. These are developer-entered CLI
commands. Automatic selection still needs the
[plugin trial](../../../docs/plans/client-verification.md#first-opencode-read), including actual MCP
negotiation, permission checks and observed tool results.
