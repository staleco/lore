# What is a System Design Record?

A **System Design Record (SDR)** explains how one Lore operation works and why the design fits its
workload. It compares alternatives, traces failures and links the evidence behind the choice. A
reviewer should be able to tell what would make another design preferable.

## How an SDR relates to an ADR

An [Architecture Decision Record (ADR)](README.md#decisions) explains an architectural choice and
its consequences. For example, [ADR 0009](decisions/0009-workspace-selection.md) explains why Lore
rejects ambiguous workspace ownership. An SDR can then ask: how do we find the project efficiently
without crossing a checkout boundary?

Link the ADR from the SDR. If a proposed design changes an accepted rule, address that change in a
[new ADR](README.md#recording-a-decision).

## Example: resolving a workspace

A client starts Lore's MCP server with `--workspace` pointing to `app/plugin/src` in this synthetic
tree. The developer has linked `app` to project `atlas`.

```text
app/                linked to atlas
  .git/
  plugin/           no link
    .git            worktree marker file
    src/            requested workspace
```

**Expected result:** startup fails before the server exposes project information. A simple search
for the nearest linked ancestor would return `atlas`, but the marker at `plugin` puts `src` in a
separate checkout. Linking `plugin` to `meridian` lets Lore select `meridian` instead.

### Execution flow

1. The [project resolver](../src/projects/resolveProject.ts) reads one developer registry snapshot.
2. The [workspace selector](../src/projects/workspace.ts) validates the absolute path, resolves its
   canonical location and builds a map from repository paths to project IDs.
3. It checks candidate paths from the workspace upward. At the first directory containing a `.git`
   file or directory, it considers that directory's link and stops. Lore rejects the workspace if it
   finds no link or finds competing project IDs within the boundary.
4. Before returning a binding, Lore verifies the selected policy and root and rechecks workspace
   ownership. The [MCP session](../packages/docs-public/architecture/mcp-server.md) keeps that
   binding for its lifetime.

### What does the map cost?

Compare two ways to match `d` candidate paths against `n` repository links in the same snapshot.
Assume bounded path lengths and constant expected time for a map lookup or insertion. Count only
matching work and extra storage for the lookup structure.

| Approach                       | Build time    | Match all paths     | Extra space |
| ------------------------------ | ------------- | ------------------- | ----------- |
| Scan the links for each path   | None          | O(d × n) worst case | O(1)        |
| Build a map once per selection | O(n) expected | O(d) expected       | O(n)        |

The map trades memory and an initial pass over the links for reuse during the ancestor walk and
ownership recheck. A scan may cost less for a small registry. Both designs must enforce the same
checkout and alias checks. Neither estimate includes reading the registry, resolving aliases or
checking markers on disk.

### Evidence and limits

The [workspace tests](../src/projects/workspace.test.ts) cover nested checkouts, conflicting links
and redirected paths. The [isolation tests](../tests/isolation/workspaceIsolation.test.ts) check
that failed bindings reveal no project details and running sessions stay bound after relinking.

Those tests establish correctness for the cases they exercise. To compare startup costs, run both
designs against the same synthetic registries, vary link count and workspace depth, and measure
latency and peak memory. Revisit the map if its construction dominates startup for typical
workloads. Follow Lore's [performance guidance](engineering/performance.md) when reporting results.

## Write a record

Check [when to write an SDR](systems/README.md#when-to-write-one), then copy the
[template](systems/0000-template.md) and follow the
[recording conventions](systems/README.md#record-a-design).
