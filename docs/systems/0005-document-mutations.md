# SDR-0005: Publish a Markdown change

- **Status:** Implemented
- **Last reviewed:** 2026-12-23
- **Decision:**
  [ADR-0005: Session isolation and filesystem confinement](../decisions/0005-isolation.md)

## Problem and workload

A client wants to save one Markdown file. While Lore prepares the bytes, another editor may create
the same file or change the original. The user expects the complete change in the source checkout
and a conflict if Lore detects a competing update. An edit of one sentence still requires checking
and publishing a whole document.

## Constraints and assumptions

Assume occasional single-file requests, from a short guide to the policy limit. Let `B` be the old
size, `S` the proposed size and `M` the allowed size, all in UTF-8 bytes.
[Lore's policy](../../lore.config.json) sets `M` to 128 KiB. An edit must read a file within `M`;
every write must fit `S` within `M`. The trusted local filesystem must support exclusive creation,
hard links and same-directory rename. The operation needs neither Git nor a network connection.

## Design and execution flow

1. [MCP dispatch](../../src/mcp/tools.ts) denies both mutations in a read-only session. Workspace
   writes require a writable registration and explicit launch consent. The engine checks write
   access independently. Metadata in a document cannot grant it.
2. A [full write](../../src/core/documents/write.ts) needs `overwrite: true` to replace an existing
   target. An [edit](../../src/core/documents/edit.ts) reads a checked snapshot and counts
   non-overlapping literal matches. Zero matches fail; several require `replaceAll: true`. Compute
   the final byte count from the per-match size change before allocating the replacement. The engine
   passes the original file version, not an overwrite flag.
3. The [writer](../../src/filesystem/writeFile.ts) checks well-formed text and final byte count.
   [Confinement](../../src/filesystem/confinement.ts) checks raw relative segments, Markdown suffix,
   exclusions, root device and inode, canonical parents and a regular singly linked target if
   present. Only a full write may create missing parents.
4. Create a private, exclusive sibling file and write the complete payload. Keep mode `0600` for
   creation or copy ordinary permission bits for replacement. Check staging identity and resolve the
   destination again. For a new target, hard-link the stage into place. For replacement, compare
   device, inode, size, timestamps and link count before rename.
5. Close the descriptor and remove the temporary name only if it still belongs to this write. Return
   the path and creation/byte counts or replacement count. The change stays uncommitted.

## Data structures, algorithms, and alternatives

| Approach                   | Operation             | Time | Extra space         | Assumptions                           |
| -------------------------- | --------------------- | ---- | ------------------- | ------------------------------------- |
| Stage then publish         | Save S prepared bytes | O(S) | O(S) temporary disk | Same-directory link or rename         |
| Write destination directly | Save S prepared bytes | O(S) | O(1) temporary disk | Exclusive create or truncate in place |

These are worst-case payload transfer costs with fixed path depth, excluding the supplied text and
filesystem latency. Direct writing saves disk space but can expose a prefix after interruption. An
edit also holds the source and replacement in memory, O(B + S) for fixed-size edit arguments.
Literal matching adds a scan whose cost depends on the target. Full overwrite does not need a copy
of the prior body.

## Failure modes

Unsafe paths, oversized output and missing consent stop publication. A competing creator keeps its
file. After an edit conflict, reread the document and reconsider the target. Replacement changes the
inode and does not copy ownership, ACLs or extended attributes.

There is no document lock or power-loss guarantee. A change between the final check and rename can
still be lost. A failure can leave created parents, a hidden stage or a completed write whose reply
never arrived. Inspect the working tree before retrying; do not replay a replacement blindly.

## Evidence and validation

- **Correctness:** [Edit tests](../../src/core/documents/edit.test.ts) check literal replacement,
  consent and unchanged originals. [Writer tests](../../src/filesystem/writeFile.test.ts) cover
  competing creation, stale edits, cleanup, dangling links and denial before directory creation.
- **Performance:** The [baseline](../engineering/performance.md) measures reads, not publication.
  Compare creation and replacement of 2 KiB and 128 KiB synthetic files on the same local volume.
  Measure p95 save latency and peak staging bytes separately from matching.
- **Revisit when:** If conflicting saves become common, compare a cooperating writer lock with
  optimistic checks. Include lock recovery and editors that do not participate.

## Related records

[Filesystem guarantees](../../packages/docs-public/architecture/security-and-isolation.md#filesystem-guarantees-and-limits)
define the race boundary. [Registry updates](0002-registry-persistence.md) use a separate writer
lock.

[System index](README.md#system-index)
