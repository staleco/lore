# SDR-0003: Search Markdown with an exact file count

- **Status:** Implemented
- **Last reviewed:** 2026-12-23
- **Decision:** [ADR-0001: Independent, local-first platform](../decisions/0001-local-first.md)

## Problem and workload

A developer searches for `atlas`. The first guide mentions it, a second file is named `atlas.md` and
a third contains it in frontmatter. With a one-file page the caller still needs a total of three.
Stopping at the first result gives the wrong count. Saving every matching line wastes memory on
broad queries.

Each CLI search or MCP `search_docs` call scans the bound documentation root. The reference workload
has 250 files; a common term can match every one. Reopening eligible files dominates the measured
workload, even when only a few snippets reach the caller.

## Constraints and assumptions

Let `N` count eligible documents, `B` the bytes read, `M` the largest body in bytes, `Q` the query
length in UTF-16 code units, `W` the work of enumerating and sorting directories and `D` the live
directory entries along the traversal stack. There is no aggregate file-count or elapsed-time cap on
the scan. [Lore's developer policy](../../lore.config.json) allows 128 KiB per document. It defaults
to five results and two lines per file, capped at 20 and five respectively. A snippet takes up to
120 UTF-16 code units before an optional `...`. Other policies can set different limits.

## Design and execution flow

1. The [CLI](../../src/cli/documents.ts) binds a project or workspace read-only and passes the
   query. [MCP](../../src/mcp/tools.ts) uses its existing session. The engine trims and lowercases
   the query, rejects empty text and clamps positive limits to the policy.
2. [Discovery](../../src/core/documents/discovery.ts) walks visible Markdown in stable directory
   order. It skips aliases and exclusions. A category filter avoids opening unrelated files, but
   still enumerates paths. A status filter needs the parsed frontmatter.
3. The [reader](../../src/filesystem/readFile.ts) checks the root, path, byte count and opened file
   version before returning UTF-8 text. [Search](../../src/core/documents/search.ts) compares the
   relative path and looks for a literal substring in the body. It never joins adjacent lines.
4. For a retained hit, collect matching line numbers and clipped text up to the per-file limit. A
   path-only hit has an empty match array. Once the page fills, a matching path suffices; otherwise
   check the body without extracting lines. Count each matching file once.

## Data structures, algorithms, and alternatives

| Approach                    | Operation       | Time         | Extra space      | Assumptions         |
| --------------------------- | --------------- | ------------ | ---------------- | ------------------- |
| Generator and bounded page  | Search one root | O(W + B + Q) | O(D + M + Q)     | One body at a time  |
| Materialized document array | Search one root | O(W + B + Q) | O(D + B + Q + N) | Retain all N bodies |

These worst-case estimates count a full scan with bounded path and query lengths, assuming linear
text processing and including per-file work in `W`. They exclude the returned summaries and
snippets. String matching costs can vary with the query. The generator avoids keeping all bodies
alive. A persistent word index would also need substring support, invalidation on external edits and
fresh access checks before returning a count or snippet.

## Failure modes

A changed root, oversized file or invalid UTF-8 can fail the search even after the page fills. The
caller receives an error rather than a partial total. Correct the file or rebind the intended root
and repeat. Reads check individual files; a concurrent edit can still make two files reflect
different moments. No search index or document changes survive the request.

## Evidence and validation

- **Correctness:** [Search tests](../../src/core/documents/search.test.ts) check clipped snippets,
  filters, excluded files, path-only hits beyond the page and cross-line rejection.
  [Read tests](../../src/filesystem/readFile.test.ts) exercise the byte boundary and invalid UTF-8.
- **Performance:** At `58d8f9b` on Intel macOS with Node.js 24.20.0, seven iterations over 250
  synthetic files gave [median / p95](../engineering/performance.md) of 250.13 / 285.51 ms for a
  rare term and 174.81 / 197.73 ms for a broad term with a 20-file page. These observations do not
  establish that broad queries are generally faster.
- **Revisit when:** If repeated searches dominate interactive latency, vary corpus size, query
  frequency and edit rate in the [benchmark](../../scripts/bench/engine.ts). Compare p95 latency and
  peak memory, checking totals and exclusions after every edit.

## Related records

[Workspace resolution](0001-workspace-resolution.md) fixes the search scope.
[Document audits](0004-document-audit.md) retain additional data to resolve cross-file references.
See the [document engine](../../packages/docs-public/architecture/document-engine.md).

[System index](README.md#system-index)
