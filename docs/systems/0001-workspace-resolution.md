# SDR-0001: Resolve a workspace to one project

- **Status:** Implemented
- **Last reviewed:** 2026-12-23
- **Decision:**
  [ADR-0009: Select one registered project from a trusted workspace](../decisions/0009-workspace-selection.md)

## Problem and workload

A client launches Lore in `app/plugin/src`. The developer linked `app` to `atlas`, but `plugin` has
its own `.git` file. Returning `atlas` would expose the parent project's documentation to a
different checkout. Lore must reject this launch unless a link inside the checkout selects one
project. See the [worked example](../what-is-sdr.md#example-resolving-a-workspace).

Selection runs once per workspace-based server launch or CLI invocation. A long-lived server
amortizes the registry read over many requests. Short commands pay for decoding and validating the
registry each time, even when only one path matches.

## Constraints and assumptions

Let `n` be the number of repository links, `p` the project count and `d` the number of non-root
ancestors including the workspace. The [registry](../../packages/docs-public/reference/registry.md)
allows 4,096 links and 1,024 projects within 1 MiB. Each candidate walk rejects more than 128
components. Path lengths are bounded for the lookup comparison below. Filesystem latency has no
fixed deadline. Selection needs local files only.

## Design and execution flow

1. For a workspace launch, [startup](../../src/mcp/startup.ts) requires an absolute `--workspace`
   without `--config` or `--root`. The [resolver](../../src/projects/resolveProject.ts) reads one
   registry snapshot.
2. [Selection](../../src/projects/workspace.ts) validates the supplied and canonical paths. It
   builds a path-to-ID map and collects whole ancestors up to the outermost possible link. This
   first pass needs no marker reads.
3. Walk those candidates from the workspace upward. Consider each link **before** stopping at a
   `.git` file or directory. Repeated links to the same ID agree. Different IDs inside the boundary
   conflict. An explicit link can work without Git metadata.
4. Expand aliases component by component and reject inconsistent ownership or a redirected stored
   link. Find the project in the snapshot,
   [verify its policy and root](../../src/registry/bindings.ts) and recheck the workspace against
   the same map. The server can now expose read tools. Writes require both a writable registration
   and `--read-write`.

## Data structures, algorithms, and alternatives

| Approach            | Operation                | Time                | Extra space | Assumptions                       |
| ------------------- | ------------------------ | ------------------- | ----------- | --------------------------------- |
| Path map            | Build and match one walk | O(n + d) expected   | O(n + d)    | Expected constant-time map access |
| Scan the link array | Match one walk           | O(n × d) worst case | O(d)        | Same candidate list, no index     |

The map also serves the ownership recheck. The table excludes registry validation, the O(p) project
search and filesystem calls. Alias walks add work: each spelling can compare up to `d` mapped paths
against a list of up to `d` canonical paths, or O(d²) comparisons per spelling if `d` bounds both
depths. A fresh map avoids invalidating a shared cache after relinking.

## Failure modes

An inaccessible or linked marker, missing owner, conflicting mapping, changed root or restricted
write launch stops startup. The caller gets a fixed stderr diagnostic and no project frames. No
registry or document changes occur. Inspect the intended checkout and correct its link explicitly.
Relinking does not revoke or redirect an existing session; stop it and launch a new one.

## Evidence and validation

- **Correctness:** [Selection tests](../../src/projects/workspace.test.ts) cover aliases, depth,
  conflicting owners and nested checkouts.
  [Isolation tests](../../tests/isolation/workspaceIsolation.test.ts) check silent protocol failure
  and independent sessions across relinking.
- **Performance:** The [baseline](../engineering/performance.md) at `58d8f9b` on Intel macOS with
  Node.js 24.20.0 measured registry read plus selection at 43.27 ms median and 68.08 ms p95 for 100
  projects and 500 links. It excludes final binding and does not isolate map construction.
- **Revisit when:** If profiles show map construction dominates short commands, compare both designs
  on identical synthetic registries, varying depth, aliases and link count. Measure cold selection
  latency and peak memory while requiring identical denial outcomes.

## Related records

[Registry updates](0002-registry-persistence.md) supply the snapshot. The
[resolution contract](../../packages/docs-public/architecture/configuration.md#resolution-contract)
governs the binding used by [MCP requests](0006-mcp-request-processing.md).

[System index](README.md#system-index)
