# System Design Records

[Developer documentation](../README.md) → System Design Records

Write a **System Design Record (SDR)** when a reviewer needs to understand how a design behaves
under a workload: which operation dominates, what it costs, how it can fail and what evidence
supports it. Start with the [workspace example](../what-is-sdr.md#example-resolving-a-workspace).

An [Architecture Decision Record](../README.md#decisions) explains why Lore follows a particular
rule. For example, [ADR 0009](../decisions/0009-workspace-selection.md) requires a workspace to
resolve to one project within a checkout. [SDR-0001](0001-workspace-resolution.md) traces the
ancestor lookup, compares ways to match registry links and explains how the
[workspace tests](../../src/projects/workspace.test.ts) check that a nested checkout cannot inherit
its parent's project. Latency claims need separate measurements.

## When to write one

Write a record when:

- One operation or flow has a workload a reviewer must understand.
- A viable alternative exists and the trade-off needs a rationale.
- Failure behavior or evidence is not obvious from the code or tests.

Skip a record when a change has no meaningful alternative, no observable workload, or is fully
covered by an ADR or existing tests. Link the ADR or test instead.

## Record a design

1. Copy the [SDR template](0000-template.md) to `NNNN-short-system-name.md`. Reserve `0000` for the
   template. Start at `0001` and use the next unused four-digit number in this directory. Keep it
   stable and independent of ADR numbers.
2. Name the operation in the title and pick one flow. Split a design that needs several workloads
   into linked records rather than widening one.
3. Fill every applicable section. Delete the `Decision` line when no ADR applies and the
   `Supersedes` line unless this record replaces an earlier design.
4. Start at **Proposed**. When implementation and evidence are in place, mark it **Implemented** and
   set `Last reviewed` to the review date.
5. Add the record number, linked title, and status to the index below.

## Status values

| Status          | Meaning                                                                      | Index action                                        |
| --------------- | ---------------------------------------------------------------------------- | --------------------------------------------------- |
| **Proposed**    | The design is recorded but not implemented or not yet supported by evidence. | Add it to the index.                                |
| **Implemented** | The design is in use and its evidence matches the current implementation.    | Keep the index current and update `Last reviewed`.  |
| **Superseded**  | A newer record replaces this design.                                         | Link both records and keep the old row for history. |

For a replacement design, use a new number. Once implemented, mark the previous record
**Superseded**, cross-link both records, and update the index.

## Review a record

- Confirm the workload and constraints still match the system.
- Recheck that the chosen approach still wins against the stated alternative.
- Separate measured results from predictions, and update the evidence links.
- Revisit the design when a stated trigger occurs, then update `Last reviewed`.

## System index

### Project onboarding

| Number | Operation                                                          | Status      |
| ------ | ------------------------------------------------------------------ | ----------- |
| 0001   | [Resolve a workspace to one project](0001-workspace-resolution.md) | Implemented |
| 0002   | [Publish a registry update](0002-registry-persistence.md)          | Implemented |

### Document operations

| Number | Operation                                                           | Status      |
| ------ | ------------------------------------------------------------------- | ----------- |
| 0003   | [Search Markdown with an exact file count](0003-document-search.md) | Implemented |
| 0004   | [Audit links, anchors and decisions](0004-document-audit.md)        | Implemented |
| 0005   | [Publish a Markdown change](0005-document-mutations.md)             | Implemented |

### Client transport

| Number | Operation                                                     | Status      |
| ------ | ------------------------------------------------------------- | ----------- |
| 0006   | [Process an MCP tool request](0006-mcp-request-processing.md) | Implemented |

### Release and publication

| Number | Operation                                                                    | Status   |
| ------ | ---------------------------------------------------------------------------- | -------- |
| 0007   | [Publish a versioned documentation site](0007-versioned-docs-publication.md) | Proposed |
