# Performance and resource bounds

Lore runs without a background daemon, persistent cache or search index
([ADR 0001](../decisions/0001-local-first.md), [ADR 0005](../decisions/0005-isolation.md)). Every
document operation validates canonical paths and byte limits directly against the source checkout.
Measure on disposable synthetic projects before proposing optimizations.

## Synthetic benchmark runner

Run the zero-dependency benchmark from the repository root:

```sh
pnpm run bench
pnpm run bench --docs 500 --iterations 10 --json
```

The runner ([`scripts/bench/engine.ts`](../../scripts/bench/engine.ts)) creates a fresh temporary
directory under `os.tmpdir()`, seeds synthetic Markdown documents across four categories
(`architecture/`, `guides/`, `reference/`, `decisions/`) and a synthetic 100-project / 500-link
registry, measures engine, registry and cold stdio MCP round-trip latency, and deletes the temporary
tree on exit.

## Reference baseline (250 synthetic docs)

Recorded on `2026-12-21` at commit `58d8f9b` with Node.js `v24.20.0` (`darwin/x64`), pnpm `12.5.1`,
250 synthetic Markdown documents (~1.6 KiB each), 100 registered projects / 500 links, and 7 engine
iterations (3 cold MCP launches). Treat these as single-machine reference figures, not hard CI
gates.

| Operation                                       | Median (ms) | p95 (ms) | Notes                                                                                |
| ----------------------------------------------- | ----------- | -------- | ------------------------------------------------------------------------------------ |
| `describe_docs`                                 | 16.96       | 66.63    | Single metadata walk; does not read file bodies                                      |
| `audit_docs`                                    | 469.58      | 590.96   | Full-tree confined read plus link, anchor and ADR metadata checks across all docs    |
| `list_docs` (unfiltered, 250 docs)              | 176.47      | 259.05   | Confined per-file read + frontmatter parse across all docs                           |
| `list_docs` (`category` + `status` filter)      | 59.05       | 77.00    | Category pre-filter skips non-matching directories before reading                    |
| `search_docs` (selective, rare sentinel)        | 250.13      | 285.51   | Full-tree confined reads; short-circuits line slicing on non-matching files          |
| `search_docs` (broad, `limit: 20` beyond limit) | 174.81      | 197.73   | Skips line slicing past `limit`                                                      |
| `read_doc` (full)                               | 0.22        | 0.24     | Single confined read + LF normalization                                              |
| `read_doc` (ranged 1..15)                       | 0.23        | 0.28     | Bounded line slice                                                                   |
| `next_adr_number` (flat)                        | 11.15       | 12.41    | Metadata filename scan only                                                          |
| Registry read + `selectWorkspace` (100p / 500r) | 43.27       | 68.08    | Full 0600 JSON parse, validation and canonical workspace resolution                  |
| Cold MCP `initialize` + `tools/list` + `search` | 609.53      | 609.53   | Fresh Node 24 child process spawn + stdio JSON-RPC handshake + full selective search |

## Cost model and practical guidance

- **Confined I/O dominates full-tree scans.** Each confined Markdown read (`realpath` + `open` +
  `fstat` + UTF-8 read) costs roughly 0.3–0.5 ms on macOS, so unfiltered `list_docs`, `search_docs`
  and `audit_docs` scale linearly with document count. `audit_docs` additionally resolves internal
  links and anchors across the visible document set.
- **Filter by category when targeting a section.** Passing `category` (for example, `decisions`)
  skips unrelated directories before opening files and cuts scan time proportionally.
- **Memory stays bounded.** `discoverDocuments` yields one document at a time, retaining only the
  requested page of summaries or search snippets (`maxListLimit`, `maxSearchLimit`,
  `maxMatchesPerFile`, `maxLineSnippetChars`, `maxDocBytes`).
- **Keep optimizations contract-preserving.** Any future speedup must preserve exact `totalMatched`
  / `totalMatchedFiles` counts, confinement checks and stateless per-request reads without
  introducing cross-session mutable caches.
