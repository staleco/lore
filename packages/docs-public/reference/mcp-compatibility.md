# MCP compatibility contract

For client setup and a first read, see
[connect Lore to your assistant](../guides/local-mcp-server.md). For a terminal-only test, use the
[JSON-RPC walkthrough](../guides/local-mcp-server.md#prepare-a-read-only-project).

**Implemented (local pre-1.0).** The local server requires either `--config PATH` or
`--workspace PATH` and defaults to read-only.
[Contract tests](../../../tests/compatibility/mcpContract.test.ts) exercise both access modes on
fresh synthetic trees.

## Optional product analytics

The server uses the same [telemetry preference](../guides/telemetry.md) as the CLI when they share a
configuration directory. With a valid project token, collection starts by default after successful
binding. Run `lore telemetry disable` and restart the server. Launch settings override the saved
preference. To opt out in the environment your client uses to launch `lore-mcp`, set
`POSTHOG_TELEMETRY=0` or `DO_NOT_TRACK=1`. A request cannot change the setting or destination.

The first successful `initialize` reports a recognized client label or `other`. The label is
self-reported and grants no access. Known tool calls report the tool name, outcome and elapsed
milliseconds. Successful `prompts/get` calls report a built-in skill name. Failures use fixed
categories. Events exclude request IDs, arguments, prompt text, results and raw client names.

Delivery runs independently of JSON-RPC responses. On shutdown the server may wait for an active
batch and one final batch, each limited to 500 ms. Collection adds no protocol frames or
diagnostics.

## Session and transport

`--workspace` selects a [linked project](../guides/workspace-selection.md) before initialization.
`--root` is valid only with `--config`. Workspace writes require both a writable registration and
`--read-write`; an unauthorized write request at launch fails rather than downgrading. Startup
failure exits `1` with a fixed stderr diagnostic and empty stdout. Requests cannot change the
selection. [Compatibility tests](../../../tests/compatibility/workspace.test.ts) compare both launch
paths in each mode.

An adapter can add `--expect-binding VALUE` once with `--workspace PATH --read-only`. The value is
`v1.` followed by 32 lowercase hexadecimal characters, a period and 64 lowercase hexadecimal
characters. Reject missing, malformed, duplicate or unsupported values and combinations with
`--config`, `--root` or `--read-write`. The server verifies the
[expected binding](../../../docs/plans/opencode-isolation.md#fixed-workspace-bindings) against the
independently resolved session before discovery. A mismatch fails startup without echoing the value.
The assertion cannot select a project or grant access. Direct launches without it still resolve the
current mapping on each start.

Send one UTF-8 JSON-RPC 2.0 object per line over stdio. Use a string or safe integer request ID.
Blank lines are ignored. The input cap is 8 MiB per frame before LF, including JSON escaping and
envelope overhead. This applies independently of the document byte cap. A clean EOF processes any
final unterminated frame. The server processes requests in order and emits one line per response.

| Method                                                 | Behavior                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `initialize`                                           | Negotiate `params.protocolVersion`: `2025-06-18`, `2025-03-26` or `2024-11-05`. Missing or unknown versions fall back to the first. Return `serverInfo`, `capabilities.tools`, `capabilities.prompts`, `protocolVersion` and `instructions` with mode and category counts. |
| `notifications/initialized`, `notifications/cancelled` | Send without an ID. Notifications produce no response. Cancellation does not interrupt synchronous work.                                                                                                                                                                   |
| `ping`                                                 | Return `{}`.                                                                                                                                                                                                                                                               |
| `tools/list`                                           | Return `tools` with names, descriptions and object input schemas reflecting current categories, mode and policy.                                                                                                                                                           |
| `tools/call`                                           | Provide `params.name` and an `arguments` object for tools with inputs. Omitted arguments default to `{}`.                                                                                                                                                                  |
| `prompts/list`                                         | Accept `{}` (omitted `params` defaults to `{}`). Return `prompts` (`onboard`, `learn`, `review`) with descriptions and an optional `focus` argument.                                                                                                                       |
| `prompts/get`                                          | Provide `params.name` (`onboard`, `learn` or `review`) and optional `params.arguments: { focus?: string }` (max 200 chars). Return a single `user` text message combining the portable read-only skill with sanitized `describe_docs` metadata for the bound project.      |

## Tool behavior

Arguments with `?` are optional. Successful calls return one `type: "text"` item. Parse
`result.content[0].text` as JSON to obtain the payload. Only the first five tools appear in
read-only mode. Both mutations also reject direct calls in that mode.

| Tool              | Arguments                                                       | Required behavior                                                                                                                                     |
| ----------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `describe_docs`   | None                                                            | Return identity, mode, categories and counts, policy limits, exclusions, conventions and next decision preview.                                       |
| `list_docs`       | `category?`, `status?`, `limit?`                                | Return paths, categories and parsed metadata; distinguish total matched from returned count.                                                          |
| `search_docs`     | `query`, `category?`, `status?`, `limit?`, `maxMatchesPerFile?` | Match paths, frontmatter and text case-insensitively. Return total matched files and bounded results with line numbers and snippets.                  |
| `read_doc`        | Exactly one of `path` or `adrNumber`; `startLine?`, `endLine?`  | Return metadata, total lines and the inclusive, one-based slice. Reject missing or ambiguous decisions.                                               |
| `next_adr_number` | None                                                            | Report the highest existing number, padded next number, range directory (or `null` when flat) and path prefix.                                        |
| `edit_doc`        | `path`, `target`, `replacement`, `replaceAll?`                  | Require a nonempty exact target. Reject zero matches; multiple matches need explicit `replaceAll`. Return replacement count.                          |
| `write_doc`       | `path`, `content`, `overwrite?`                                 | Create an allowed file and any necessary parents. Replacing an existing file requires explicit `overwrite`. Return creation status and bytes written. |

Preserve optional frontmatter fields, including scalar metadata, permission lists and navigation
maps. An empty document can have empty metadata. Preserve result field names and shapes in
compatibility tests using synthetic data.

Paths are relative POSIX strings subject to
[filesystem restrictions](../architecture/security-and-isolation.md). `adrNumber` is a digit string.
Lines and limits are positive safe integers. The engine clamps `endLine` to `totalLines`. Category
and status filters are case-insensitive; advertised category choices reflect the last discovery.
List and search use [policy defaults and maxima](../architecture/configuration.md#example-policy).
Requests above a result maximum are capped. `replaceAll` and `overwrite` are booleans, defaulting to
false. Empty replacement text deletes the target; empty document content is allowed.

## Payload fields

- `describe_docs`: `serverName` and `serverVersion` match `initialize.serverInfo`. Also returns
  `readOnly`, `allowedExtensions`, `excludedPaths`, `limits`, `conventions`, `totalDocs`,
  `categories` (`name`, `docCount`, `description`) and `adr` (`directory`, `digits`, `bucketSize` as
  a positive integer or `null` for flat directories, `next`).
- `list_docs`: `totalMatched`, `returned` and `docs` with `path`, `category` and `frontmatter`.
- `search_docs`: `query`, `totalMatchedFiles` and `results` with those same document fields plus
  `matches` (`lineNumber`, `line`). A path-only match can have an empty `matches` array.
- `read_doc`: the document fields plus `totalLines`, `startLine`, `endLine` and `content`.
- `next_adr_number` and `adr.next`: `highestNumber` (null for no decisions), `nextNumber`,
  `bucketDirectory` (range directory string, or `null` when `bucketSize` is `null`) and
  `suggestedPathPrefix`. Exhaustion fails both preview-bearing tools.
- `edit_doc`: `path`, `replacements`. `write_doc`: `path`, `created`, `bytesWritten`.
- `prompts/list`: `prompts` array of
  `{ name, description, arguments: [{ name: "focus", description, required: false }] }`.
- `prompts/get`: `{ description, messages: [{ role: "user", content: { type: "text", text } }] }`.
  Prompts never expose excluded paths, document bodies or workstation paths, and never enable
  mutations.

For example, in an authorized writable session with no `notes/hello.md`, send:

```text
{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"write_doc","arguments":{"path":"notes/hello.md","content":"Hello"}}}
```

The decoded text payload is `{"path":"notes/hello.md","created":true,"bytesWritten":5}`. Repeating
this request fails without changing the file. Read it before deciding whether to edit or explicitly
overwrite it.

## Failures and compatibility

Malformed JSON or invalid UTF-8 returns `error.code` `-32700`. Invalid envelopes and oversized
frames return `-32600` with null ID. Unknown methods return `-32601`, invalid method parameters
`-32602`, and unexpected dispatch failures `-32603`. A valid `tools/call` with an unknown tool,
invalid arguments, denied access or document failure returns `result.isError: true` and one plain
text message instead of a JSON payload.

Compared with the previous server, Lore reports its own identity, requires explicit binding,
requires `--read-write` for mutations and treats `--root` as an assertion. Tool arguments reject
unknown fields and explicit nulls. Errors omit raw input and filesystem details. For comparison
instructions, see [testing](../../../docs/engineering/testing.md#optional-reference-comparison).
