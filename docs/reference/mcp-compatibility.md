# MCP compatibility target

**Planned contract for the first Lore server.** These tools are not available from the foundation
checkout. Use this page as an acceptance checklist during extraction.

## Session and transport

Use newline-delimited JSON-RPC 2.0 on stdio. Support initialization, initialized and cancelled
notifications, ping, tool listing and calls. Preserve negotiation for `2025-06-18`, `2025-03-26` and
`2024-11-05`, with the first as the fallback. Do not respond to notifications.

Validate the binding before any project-specific response. Initialization and `describe_docs` must
agree on server name, version and effective mode. Instructions and tool descriptions must reflect
the bound project. Discover category choices and limits from the live tree and policy.

## Tool behavior

Arguments with `?` are optional. Successful calls return JSON payloads in MCP text content.
Distinguish tool errors (`isError`) from malformed protocol requests.

| Tool              | Arguments                                                       | Required behavior                                                                                                                                     |
| ----------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `describe_docs`   | None                                                            | Return identity, mode, categories and counts, policy limits, exclusions, conventions and next decision preview.                                       |
| `list_docs`       | `category?`, `status?`, `limit?`                                | Return paths, categories and parsed metadata; distinguish total matched from returned count.                                                          |
| `search_docs`     | `query`, `category?`, `status?`, `limit?`, `maxMatchesPerFile?` | Match paths, frontmatter and text case-insensitively. Return total matched files and bounded results with line numbers and snippets.                  |
| `read_doc`        | Exactly one of `path` or `adrNumber`; `startLine?`, `endLine?`  | Return metadata, total lines and the inclusive, one-based slice. Reject missing or ambiguous decisions.                                               |
| `next_adr_number` | None                                                            | Report the highest existing number, padded next number, policy-specific range directory and path prefix.                                              |
| `edit_doc`        | `path`, `target`, `replacement`, `replaceAll?`                  | Require a nonempty exact target. Reject zero matches; multiple matches need explicit `replaceAll`. Return replacement count.                          |
| `write_doc`       | `path`, `content`, `overwrite?`                                 | Create an allowed file and any necessary parents. Replacing an existing file requires explicit `overwrite`. Return creation status and bytes written. |

Preserve optional frontmatter fields, including scalar metadata, permission lists and navigation
maps. An empty document can have empty metadata. Preserve result field names and shapes in
compatibility tests using synthetic data.

Only the first five tools may appear in read-only mode. Test direct calls to **both** mutations
independently of discovery. Check
[filesystem restrictions](../architecture/security-and-isolation.md) in both modes.
