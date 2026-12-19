# Try the local MCP server

Use the pinned [Node.js 24 version](../../.node-version) and a Lore checkout. To try the server with
automatic setup and cleanup, follow [local setup](../../CONTRIBUTING.md#local-setup) and run
`pnpm test:integration`. The following manual example uses only Node and a disposable project.

## Prepare a read-only project

1. Create an empty `atlas/` directory outside the Lore checkout. Inside it, create `docs/` and save
   the [example policy](../architecture/configuration.md#example-policy) as `lore.config.json`
   alongside `docs/`.
2. Create `atlas/docs/hello.md` with the single line `Hello Atlas`.
3. From the Lore checkout, substitute the absolute path to the policy:

```sh
node src/mcp/server.ts --config /absolute/path/to/atlas/lore.config.json
```

The server waits silently for input. A client launching from another directory should also use an
absolute path to [`server.ts`](../../src/mcp/server.ts).

| Option             | Meaning                                                                                  |
| ------------------ | ---------------------------------------------------------------------------------------- |
| `--config PATH`    | Absolute path to a JSON policy outside the documentation tree.                           |
| `--workspace PATH` | Absolute directory in a linked checkout.                                                 |
| `--root PATH`      | Optional absolute directory that must resolve to the policy's root. Requires `--config`. |
| `--read-only`      | Explicitly select the default access mode.                                               |
| `--read-write`     | Enable `edit_doc` and `write_doc` for this process.                                      |

Choose exactly one of `--config` and `--workspace`, and at most one access flag. Unknown or
duplicate options and conflicting roots fail startup. For
[workspace launches](workspace-selection.md), `--read-write` also requires a writable registration.

The OpenCode preview adds
[`--expect-binding VALUE`](../reference/mcp-compatibility.md#session-and-transport) to an explicit
read-only workspace launch. Leave it out for manual startup. If a retry fails after relinking, check
`lore status --workspace PATH` and retire the old registration before fresh setup. Never remove the
check from an adapter command to force a retry.

## Exchange messages

Send one JSON object per line on stdin, waiting for the initialization result before continuing:

```text
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"example","version":"1"}}}
```

Expect `result.serverInfo.name` to be `lore`, with the [package version](../../package.json).
Instructions should say `read-only` and show `root (1)`. Then send:

```text
{"jsonrpc":"2.0","method":"notifications/initialized"}
{"jsonrpc":"2.0","id":2,"method":"tools/list"}
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"read_doc","arguments":{"path":"hello.md","endLine":1}}}
```

The notification has no response. Request `2` lists five tools. For `3`, parse
`result.content[0].text` as JSON: `path` is `hello.md` and `content` is `Hello Atlas`. Close stdin
(Ctrl-D on an empty terminal line) to finish. A clean EOF exits with status `0`.

## Troubleshooting and writes

- Startup failure exits with status `1` and a short stderr diagnostic. Verify the policy location,
  its JSON and its `docsRoot` relative to the policy file. Check any `--root` assertion and restart.
- For a tool response with `isError: true`, read the text as a message. Check the
  [tool contract](../reference/mcp-compatibility.md) and the effective mode before retrying.
- For authorized changes, restart with `--read-write`. Writes affect the selected project's Markdown
  directly. Review edits there. Omitting the flag on the next launch restores read-only access; it
  does not undo changes.

## Run the automated dual-consent write check

To verify default read-only denial alongside dual-consent `write_doc`, `edit_doc`, `replaceAll` and
overwrite protection without pasting JSON by hand, run the self-contained synthetic runner from the
Lore checkout root:

```sh
node tests/verification/mcp/dualConsentWrite.ts --synthetic
```

It creates a disposable synthetic registry and checkout under the system temporary directory, leaves
real registries and documents untouched, prints one sanitized JSON pass/fail report and removes its
temporary files on exit.

This exercise verifies a local process. Client registration and adoption follow the
[separate pilot sequence](../plans/roadmap.md#adoption-and-rollback).
