# SDR-NNNN: [Name the operation or flow]

- **Status:** Proposed
- **Last reviewed:** YYYY-MM-DD
- **Decision:** ADR-NNNN: Name the decision
- **Supersedes:** SDR-NNNN: Name the earlier record

> Follow [Record a design](README.md#record-a-design) to number and index this record. Replace the
> prompts and remove this note. Link the relevant ADR and any record this design replaces. Remove
> `Decision` or `Supersedes` when it does not apply. Set `Last reviewed` when you review the design.

## Problem and workload

Who starts the operation and what result do they need? Describe one flow, such as a CLI search or an
MCP session starting from a workspace. Give typical and peak input sizes, how often the operation
runs and which step dominates the cost. Label estimates.

## Constraints and assumptions

Define the variables and units used below. Identify the applicable limits on time, memory, bytes,
filesystem work and result counts. Which guarantees must hold offline? Where do the project policy,
developer settings and session access mode constrain the operation?

## Design and execution flow

Trace the input through the
[responsible modules](../../packages/docs-public/architecture/overview.md#source-boundaries) to the
caller's result. For document operations, show when Lore verifies the project, confines paths to the
documentation root and checks access. Describe any writes, required consent and side effects that
can finish after the caller receives a result.

## Data structures, algorithms, and alternatives

Name the data structures the design keeps in memory or storage and the algorithm behind each
dominant operation. Compare the chosen approach with a viable alternative:

| Approach                             | Operation        | Time             | Extra space | Assumptions  |
| ------------------------------------ | ---------------- | ---------------- | ----------- | ------------ |
| [Chosen data structure or algorithm] | [Operation]      | [Cost and class] | [Cost]      | [Conditions] |
| [Alternative]                        | [Same operation] | [Cost and class] | [Cost]      | [Conditions] |

State whether each cost is worst-case, average, expected, or amortized, and why the trade-off fits.
Extra space excludes the input and output the operation must process. If no alternative was viable,
name the rejected option and why instead of inventing a weaker one.

## Failure modes

What can fail or become stale? Consider a redirected path, a conflicting binding, a limit reached
mid-scan or an interrupted write. For each relevant case, describe what the caller sees, which data
stays private, what may have changed on disk and how to recover safely.

## Evidence and validation

- **Correctness:** Link [synthetic tests or fixtures](../engineering/testing.md). State which
  outcomes they verify, including denied access and unchanged files where applicable.
- **Performance:** Separate derived bounds from [measurements](../engineering/performance.md). Give
  the synthetic workload, environment, metric and baseline. For predictions, describe the experiment
  that would confirm or disprove them.
- **Revisit when:** Identify the observable change that would make another design preferable.

## Related records

Link relevant ADRs, interface contracts, implementation files, and any record this replaces.

[System index](README.md#system-index)
