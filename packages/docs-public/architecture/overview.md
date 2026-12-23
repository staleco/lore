# Architecture overview

**Current state:** the [local MCP server](mcp-server.md) runs the
[document engine](document-engine.md) in the same process and binds one project at startup. The
[CLI](../reference/cli.md) searches and reads documents, checks local availability and manages a
[developer registry](registry.md). It can diagnose one project and inspect a registration for
[OpenCode](../reference/opencode.md), [Codex](../reference/codex.md),
[Claude Code](../reference/claude-code.md), [Antigravity](../reference/antigravity.md),
[Cursor](../reference/cursor.md) or [VS Code](../reference/vscode.md).

## Process model

A developer runs a command or a client starts a local stdio process. A command that only reports the
installed version needs no project. A process serving documentation must first obtain a verified
session. There is no background service, persistent index or synchronized document copy.

```text
CLI commands ───┬── diagnostics and client adapters
                ├── registry management
                │
MCP requests ───┴── bound document operations ── confined filesystem ── Markdown
                              ▲
                              │ immutable session
                     project resolution
                      /              \
             developer binding    project policy
```

## Source boundaries

| Location             | Responsibility                                                   | Keep out                                     |
| -------------------- | ---------------------------------------------------------------- | -------------------------------------------- |
| `src/core/`          | Discovery, metadata, search, ADR operations and document changes | Client APIs, environment variables, JSON-RPC |
| `src/filesystem/`    | Confined document I/O, canonical paths and byte limits           | Tool dispatch and presentation               |
| `src/policy/`        | Validate project rules and resolve policy-relative paths         | Workstation defaults                         |
| `src/configuration/` | Parse bounded developer JSON and reject duplicate keys           | Project authority and client semantics       |
| `src/projects/`      | Verify repository identity and produce a bound session           | Document retrieval                           |
| `src/registry/`      | Read and atomically update developer mappings                    | Edits to a project's working tree            |
| `src/mcp/`           | Framing, negotiation, schemas, validation and dispatch           | Independent document or access logic         |
| `src/cli/`           | Commands, human output and process exit codes                    | Duplicate application behavior               |
| `src/diagnostics/`   | Collect and distinguish evidence of availability                 | Raw configuration and document output        |
| `src/skills/`        | Portable read-only developer enablement skill prompts            | Client config writes, Git execution, I/O     |
| `src/clients/`       | Platform-specific inspection, installation and restoration       | Project policy decisions                     |
| `src/telemetry/`     | Opt-out product events and bounded PostHog delivery              | Document text, arguments and persistent IDs  |

The entrypoint assembles these modules. Project resolution consumes validated policy and developer
settings. The document engine consumes the resulting session and confined filesystem operations.
Adapters translate requests and results without giving the engine a dependency on a specific client.
Share domain types at the boundary that owns them; keep wire types in the transport.

The CLI and bound MCP server can create an
[optional event collector](../reference/cli.md#optional-product-analytics) for one process. The TUI
launcher reports the mode it ran. The document engine and project policy have no telemetry settings
or network responsibilities.

`src/projects/` resolves an explicit policy or a
[linked workspace](configuration.md#resolution-contract). MCP and the CLI share
[`src/version.ts`](../../../src/version.ts) for software identity. [Diagnostics](diagnostics.md)
probe a new read-only server. The [OpenCode adapter](client-integrations.md) is in preview.

## Example: reading a decision through MCP

1. At startup, resolve [one project](configuration.md) and establish its access mode.
2. The MCP adapter validates the request for a decision number. The caller cannot supply a project
   override with the request.
3. The engine searches allowed files under the policy's decision directory. Missing or duplicate
   numbers yield a clear error.
4. The filesystem layer checks the target and size before reading. The engine parses frontmatter and
   applies any requested line range.
5. The adapter returns a [protocol result](../reference/mcp-compatibility.md).

The [document CLI](../../../src/cli/documents.ts) binds a linked workspace read-only for each
invocation. It calls the same engine directly for search and path-based reads. It renders results
only after the operation succeeds, so a failed scan cannot print partial matches. The
[CLI tests](../../../src/cli/documents.test.ts) use separate projects with identical document paths.

**Optional companion:** [ADR 0014](../../../docs/decisions/0014-charm-tui-package.md) adds an
optional Go Charm v2 TUI package (`packages/lore-tui`, `@staleco/lore-tui`) invoked by `lore tui`.
It operates strictly as an external read-only stdio MCP client against Lore's server, keeping
confinement, policy validation and document I/O inside Lore's Node.js 24 core.

See [isolation rules](security-and-isolation.md) and
[ADR 0002](../../../docs/decisions/0002-modules.md).
