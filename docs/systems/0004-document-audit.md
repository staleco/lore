# SDR-0004: Audit links, anchors and decisions

- **Status:** Implemented
- **Last reviewed:** 2026-12-23
- **Decision:**
  [ADR-0005: Session isolation and filesystem confinement](../decisions/0005-isolation.md)

## Problem and workload

`lore docs check` must resolve a link from `a.md` to `z.md#setup` even though `z.md` comes later in
traversal order. A contributor or CI job runs one audit per selected documentation root. The
reference workload has 250 documents. A large index can link to every heading in the tree, so link
density matters independently of file count.

## Constraints and assumptions

Let `N` count visible Markdown paths, `H` collected anchor keys and `A` pending fragment references.
Let `M` be the largest body in bytes and `F` the finding limit. The
[developer policy](../../lore.config.json) caps each file at 128 KiB. The engine retains 500
findings by default, with separate counters for every error and warning. Neither limit caps the
total number of paths, anchors or references. The audit runs offline without following external
links or modifying documents.

## Design and execution flow

1. The [CLI](../../src/cli/docsCheck.ts) requires exactly one workspace, registered project or
   explicit policy. It verifies a read-only session. A supplied root is an assertion on the policy.
2. The [auditor](../../src/core/documents/audit.ts) materializes the ordered visible paths from
   [confined discovery](../../src/filesystem/confinement.ts) and builds a membership set. A map from
   decision number to first path detects duplicates even before body parsing.
3. Read each document once through the confined reader. Check frontmatter boundaries and decision
   metadata. [Collect anchors](../../src/core/documents/anchors.ts) from headings and explicit HTML
   anchors, including numbered duplicate headings. Skip fenced code. Link scanning also skips inline
   code and images.
4. Resolve relative Markdown references against the source directory. Check directory links against
   their `README.md`. Queue same-file and cross-file fragments with source locations. After the
   scan, check each against its target's anchor set. This resolves forward references without
   opening a link target on demand.
5. Return the totals, retained findings and truncation flag. The CLI applies `--errors-only` to the
   retained list **after** counting. If 500 warnings precede an error, the filtered list can be
   empty while the error total still causes exit code 1.

## Data structures, algorithms, and alternatives

| Approach                       | Operation             | Time                      | Extra space  | Assumptions                                   |
| ------------------------------ | --------------------- | ------------------------- | ------------ | --------------------------------------------- |
| Sets and deferred references   | Resolve all fragments | O(N + H + A) expected     | O(N + H + A) | Expected constant-time map and set operations |
| Scan arrays for each reference | Resolve all fragments | O(A × (N + H)) worst case | O(N + H + A) | Same parsed keys, linear membership checks    |

The comparison isolates lookup and index construction with bounded key lengths. Both designs also
traverse directories, read the corpus and parse Markdown. Parsing time depends on line structure.
Splitting the current body into lines takes O(M) extra space. The output cap `F` bounds the number
of retained findings, not the memory needed for paths, anchors and references.

## Failure modes

- A relative link escaping the root produces a warning. Lore never opens the outside target. Missing
  internal Markdown paths and missing anchors on parsed targets are errors.
- An unreadable file or unclosed header produces an error. The audit continues without its anchor
  set, avoiding speculative missing-anchor errors. Fix the source error and check again.
- Binding or traversal failure can prevent a report. Inspect access and rerun on a stable tree.
  Warnings alone leave the exit code at zero.

## Evidence and validation

- **Correctness:** [Engine tests](../../src/core/documents/audit.test.ts) cover duplicate ADRs,
  escaped links, unreadable files, anchors and exact totals after truncation.
  [CLI tests](../../src/cli/docsCheck.test.ts) exercise selectors and report rendering.
- **Performance:** The [baseline](../engineering/performance.md) at `58d8f9b` on Intel macOS with
  Node.js 24.20.0 measured 469.58 ms median and 590.96 ms p95 over seven audits of 250 synthetic
  documents. It does not establish a memory bound for dense link graphs.
- **Revisit when:** If peak memory grows with pending references, hold document count and bytes
  constant, vary fragment density and compare peak memory and latency against a two-pass reader that
  collects anchors first and rereads sources to check links.

## Related records

[Search](0003-document-search.md) has different retention needs. The
[CLI contract](../../packages/docs-public/reference/cli.md) defines the contributor-facing command.

[System index](README.md#system-index)
