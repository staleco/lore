# Working on the MCP adapter

Start with [ADR 0006](../../docs/decisions/0006-mcp.md) and the
[MCP compatibility target](../../packages/docs-public/reference/mcp-compatibility.md). These define
the contract for extraction. Verify actual implementation before describing any tool as available.

## Trace a request

1. Verify project authority **before** initialization instructions, schema construction or tool
   discovery. Keep the session fixed for the lifetime of the process.
2. Parse newline-delimited JSON-RPC. Preserve IDs and negotiated protocol versions. Keep valid
   notifications silent. Distinguish malformed frames, invalid requests and tool execution errors.
3. Derive descriptions, category choices, argument limits and tool visibility from the session.
   Avoid hardcoded adopter names or workspace paths. Align `initialize` and `describe_docs` with the
   same identity and mode.
4. Validate call arguments at runtime, even when the client has received a schema. Reject direct
   calls to both mutations in read-only mode before touching the filesystem.
5. Delegate to shared domain operations. Preserve the result envelope and field semantics. Emit one
   complete response frame per request. Keep human diagnostics on stderr and redact sensitive input.
   Never print banners, debug messages or CLI help to protocol stdout.

## Verification

For an authorized process test, launch Node against a synthetic project from an unrelated working
directory. Parse every stdout frame. Check handshake, discovery, valid requests, invalid input,
notification silence, mode-specific denial and clean shutdown on EOF. Exercise write behavior only
in disposable trees. Bound process lifetime and ensure cleanup if assertions fail.

Review any contract change under [compatibility guidance](COMPATIBILITY.md). Keep client-specific
registration and diagnostic behavior out of the transport.
