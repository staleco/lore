# SDR-0002: Publish a registry update

- **Status:** Implemented
- **Last reviewed:** 2026-12-23
- **Decision:** [ADR-0008: Developer-owned project registry](../decisions/0008-project-registry.md)

## Problem and workload

A developer registers a policy and links two checkouts in one command. If the second checkout
already belongs to another project, neither the new project nor the first link should appear.
Another command might be updating the same registry at the same time.

Expect occasional onboarding writes and frequent reads at startup. Even a one-link change pays for a
full registry read, validation, serialization and file sync. The write stays local and does not
require unrelated projects to be online.

## Constraints and assumptions

The [storage contract](../../packages/docs-public/reference/registry.md) requires a private `0700`
directory outside checkouts and served trees, and a singly linked `0600` file owned by the user. Let
`b` be the larger of the old and new JSON sizes in bytes, `n` the larger combined record count and
`k` the number of supplied paths. Each snapshot must fit 1 MiB, 1,024 projects and 4,096 links. A
batch accepts at most 4,096 paths. Writers must cooperate on the same local filesystem.

## Design and execution flow

1. [Registration](../../src/registry/projects.ts) verifies the policy and root, defaults to
   read-only and [pins the requested paths](../../src/registry/repositories.ts) before locking.
2. [Storage](../../src/registry/storage.ts) exclusively creates `projects.lock` **before** reading
   `projects.json`. This prevents two cooperating writers from deriving changes from the same
   outdated snapshot. Readers do not take the lock.
3. [Validation](../../src/registry/validation.ts) checks strict JSON, schema, uniqueness and link
   ownership. Registration cannot silently change a grant. Recheck the project and each supplied
   path under the lock, including aliases. An identical registration returns the original snapshot
   and skips publication.
4. Validate and sort the new records, then check the encoded byte count.
   [Publication](../../src/registry/publication.ts) writes a private sibling file, sets its mode and
   syncs its descriptor. Recheck the directory, lock, staged file and previous target before
   renaming the stage over the registry. Initial creation instead uses an exclusive hard link so a
   competing initializer wins.
5. [Cleanup](../../src/registry/lock.ts) removes only names that still identify the files this
   operation created. No project files or running sessions change.

## Data structures, algorithms, and alternatives

| Approach                   | Operation      | Time                        | Extra space                         | Assumptions                      |
| -------------------------- | -------------- | --------------------------- | ----------------------------------- | -------------------------------- |
| Sorted JSON snapshot       | Commit a batch | O(b + n log n + k) expected | O(b + n + k) RAM, O(b) disk         | Hash maps and comparison sorting |
| Transactional B-tree store | Commit a batch | O((k + 1) log n) worst case | O(k + 1) changes plus journal pages | Indexed keys, one transaction    |

These are cost models for local data processing with bounded path lengths, excluding policy and path
I/O, storage latency and database setup. The second estimate counts worst-case tree searches with a
fixed number of indexes. It would require a storage migration and transactional recovery. The
current caps make a complete, inspectable JSON snapshot practical.

## Failure modes

A busy lock fails immediately. Invalid input, a late mapping conflict or a failed staging write
leaves the previous snapshot in place. A detected target change raises a conflict. The lock cannot
stop an unrelated writer between the last check and rename. A crash may leave a lock or temporary
file, including after publication. Inspect the current registry and follow
[recovery](../../packages/docs-public/guides/registry-recovery.md) before retrying. File sync alone
does not guarantee directory durability after power loss.

## Evidence and validation

- **Correctness:** [Batch tests](../../src/registry/repositories.test.ts) verify all-or-nothing
  updates. [Lock](../../src/registry/lock.test.ts) and
  [publication](../../src/registry/publication.test.ts) tests cover contention, interrupted writes,
  competing initialization and external replacement.
- **Performance:** The [registry baseline](../engineering/performance.md) measures reads and
  selection only. To measure writes, time new and repeated two-link batches in disposable homes with
  100 projects and 500 links, then near capacity. Compare lock duration, bytes written and p95
  latency on the same filesystem.
- **Revisit when:** Regular lock conflicts or sync costs that dominate onboarding justify comparing
  transactional storage with the current snapshot design.

## Related records

[ADR-0004: Ownership](../decisions/0004-ownership.md) separates developer state from project files.
[Workspace resolution](0001-workspace-resolution.md) consumes a published snapshot.

[System index](README.md#system-index)
