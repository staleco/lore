# SDR-0006: Process an MCP tool request

- **Status:** Implemented
- **Last reviewed:** 2026-12-23
- **Decision:** [ADR-0006: MCP transport and compatibility](../decisions/0006-mcp.md)

## Problem and workload

A client sends a `tools/call` request on a persistent stdio connection. One read can contain several
requests or half of a UTF-8 character. A malformed or oversized line must not turn its trailing
bytes into a second command. A slow consumer must not cause an unbounded queue of completed replies.

Expect many small requests per server and occasional large document writes. A small search request
can take longer than a large frame because the tool reads a whole tree. A request waits behind
earlier calls on the same stream.

## Constraints and assumptions

Let `B` count input bytes in one line, `L` be the 8 MiB input limit and `R` the serialized reply
size in bytes. A typical ping fits in the initial 4 KiB buffer. The newline delimiter does not count
toward `L`. The cap limits framing, not parsed objects, tool memory or response size. Document
limits come from the verified policy. The transport sets no per-tool deadline.

## Design and execution flow

1. The [entrypoint](../../src/mcp/server.ts) calls [startup](../../src/mcp/startup.ts) before
   consuming stdin. An explicit policy or trusted workspace fixes one session. The server defaults
   to read-only. It advertises five tools in that mode and adds two mutations for writable sessions.
   No request can supply a new project or elevate access.
2. The [transport](../../src/mcp/transport.ts) scans binary chunks for LF and copies fragments into
   a reusable buffer. Grow to the larger of twice the capacity and the required length, up to `L`.
   On clean EOF, finish the last frame even without a newline.
3. Validate UTF-8, trim, ignore blank lines and parse JSON. The
   [protocol](../../src/mcp/protocol.ts) checks the envelope. A notification without an ID returns
   silently before dispatch, even if it names a mutation. A request with ID `0` gets a response with
   ID `0`.
4. [Tool dispatch](../../src/mcp/tools.ts) rejects read-only mutations before argument validation or
   I/O. Check the selected tool's policy-derived schema at runtime, then call the session's engine.
   A successful result carries serialized domain data in one text item.
5. Serialize the envelope and yield one newline-terminated reply through a stream pipeline with
   backpressure. Only protocol frames go to stdout. Optional
   [event delivery](../../src/telemetry/telemetry.ts) can complete after the reply. The server
   closes the collector on exit; protocol work does not depend on delivery.

## Data structures, algorithms, and alternatives

| Approach                      | Operation          | Time             | Extra space          | Assumptions                           |
| ----------------------------- | ------------------ | ---------------- | -------------------- | ------------------------------------- |
| Geometrically growing buffer  | Accumulate B bytes | O(B) amortized   | O(L) retained        | Reuse capacity across frames          |
| Concatenate on every fragment | Accumulate B bytes | O(B²) worst case | O(B) peak live bytes | One-byte fragments, copy every prefix |

For accepted frames, doubling bounds the sum of copied prefixes. The current design retains its
high-water capacity for the session. Both approaches still have to decode and parse the request,
execute the tool and serialize the reply. A reply requires O(R) serialization space in addition to
the domain result. Sequential processing preserves write order at the cost of waiting behind a slow
tool.

## Failure modes

Startup denial emits a fixed stderr diagnostic and no frames. Oversize input is discarded through
the delimiter or EOF and produces one `-32600` error. Invalid UTF-8 or JSON returns `-32700`. The
next complete frame can proceed. [Protocol errors](../../src/mcp/errors.ts) are distinct from tool
failures, which return `result.isError` with safe text. If the output pipe fails, a write may
already have completed. Inspect the document before issuing another request.

## Evidence and validation

- **Correctness:** [Transport tests](../../src/mcp/transport.test.ts) cover split characters, buffer
  growth, EOF and recovery. [Protocol tests](../../src/mcp/protocol.test.ts) check silent
  notifications and preserved IDs. [Tool tests](../../src/mcp/tools.test.ts) check denied calls,
  unchanged files and redaction.
- **Performance:** The [cold baseline](../engineering/performance.md) at `58d8f9b` on Intel macOS
  with Node.js 24.20.0 recorded a 609.53 ms median across three launches including initialization,
  tool listing and search over 250 synthetic files. It does not measure warm framing latency.
- **Revisit when:** If short calls stall behind scans, time pings before and after a broad search
  with fast and throttled readers. Measure queue delay and peak memory before considering bounded
  concurrency, and require ordered mutations.

## Related records

[MCP contract](../../packages/docs-public/reference/mcp-compatibility.md) ·
[Workspace resolution](0001-workspace-resolution.md) · [Search](0003-document-search.md) ·
[Document mutations](0005-document-mutations.md)

[System index](README.md#system-index)
