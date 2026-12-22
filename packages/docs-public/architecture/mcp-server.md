# Local MCP server

One Node process serves one project over stdio. The client owns the process lifetime. The
[launch guide](../guides/local-mcp-server.md) shows a complete read-only session; the
[wire contract](../reference/mcp-compatibility.md) defines methods, tools and errors.

## Startup and authority

The [entrypoint](../../../src/mcp/server.ts) validates launch options and binds an immutable
[project session](configuration.md) before accepting input. A failed binding ends the process
without advertising tools or project metadata. The [startup module](../../../src/mcp/startup.ts)
passes bound operations, category discovery, policy and access mode to the adapter. Request data
cannot select another root or grant write access.

`--workspace` selects a registered binding through the
[workspace resolver](configuration.md#resolution-contract). The server uses the exact session
created during verification. A writable registration alone starts read-only; `--read-write` also
requires that registration to permit writes. A direct `--config` launch uses its explicit policy
independently of the registry. Both routes use the same engine and wire contract.

`initialize` reports [Lore's identity](../../../src/version.ts) and instructions with the effective
mode and category counts. `tools/list` refreshes category choices on each call. Both use the
engine's [metadata walk](../../../src/core/documents/describe.ts) independently of the next ADR
preview. An exhausted decision sequence prevents `next_adr_number` and `describe_docs` from
returning a preview, but clients can still initialize, discover tools and read documents.

## From a frame to an edit

1. The [transport](../../../src/mcp/transport.ts) accumulates bytes up to the request limit. It
   discards an oversized frame through its delimiter so no suffix can become a new request.
2. The [protocol handler](../../../src/mcp/protocol.ts) checks the envelope, identifies
   notifications and routes requests. It preserves the request ID on success and method errors.
3. [Dispatch](../../../src/mcp/tools.ts) checks mutation access before touching documents. It
   validates arguments against the same [field definitions](../../../src/mcp/toolSchemas.ts) used
   for advertisement, without rescanning the tree just to validate a call.
4. The [engine](document-engine.md) checks access again and applies an exact edit under the
   [filesystem rules](security-and-isolation.md). A repeated target requires explicit consent.
5. The adapter returns a single text item with the replacement count or a sanitized tool error. Only
   JSON-RPC frames go to stdout. Stream backpressure limits outstanding output.

Requests execute in order. Cancellation notifications are silent and cannot interrupt a synchronous
operation already in progress. If the connection closes during an edit, inspect the file before
retrying: a missing response does not establish whether publication succeeded.

See [ADR 0006](../../../docs/decisions/0006-mcp.md) and the
[process tests](../../../docs/engineering/testing.md).
