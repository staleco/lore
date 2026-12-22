# Documenting Lore interfaces

Use for MCP tools, CLI commands, configuration and any supported programmatic interface. First
identify the caller and check the implementation, schema and tests. Mark a contract as a **target**
when it is specified but not implemented. Never infer support from a roadmap entry.

## Describe observable behavior

1. State scope, status, prerequisites and the source of project authority.
2. Name inputs exactly. Distinguish required, optional, mutually exclusive and defaulted inputs.
   Include units, bounds and path bases where relevant.
3. Show a minimal synthetic request and expected result. Explain what changes on disk and how
   restricted access affects the operation.
4. Include at least one actionable failure. Describe error shape, side effects and safe recovery.
5. Link related contracts and migration guidance if behavior has changed.

## Choose the right details

- **MCP:** match names, schemas, result fields, tool errors and mode visibility to the
  [compatibility contract](../../packages/docs-public/reference/mcp-compatibility.md). Distinguish
  the transport envelope from the tool's payload.
- **CLI:** specify arguments, streams, exit status, confirmation requirements and noninteractive
  behavior. Identify whether output is for people or programs.
- **Configuration:** identify the owner, file location, validation rules and conflict handling.
  Explain what must be reloaded or restarted. Do not imply an invalid binding falls back to another.

Use fictional inputs and show only the relevant fields. Never publish a captured session as an
example or describe internal helpers as a supported extension API.
