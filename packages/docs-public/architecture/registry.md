# Developer registry

The [registry](../reference/registry.md) stores developer-owned project bindings and repository
associations. It lets `status --project` select an explicit target without copying documentation,
starting a daemon or changing a client. See the
[proposed decision](../../../docs/decisions/0008-project-registry.md).

## From registration to probe

1. The [CLI parser](../../../src/cli/registryArguments.ts) checks the ID, options and absolute
   paths. [Registration](../../../src/registry/projects.ts) uses the shared
   [binding check](../../../src/projects/verifyBinding.ts) to resolve the policy and documentation
   root. An independent `--root` must agree. Store the canonical pair even if the caller omitted it.
2. [Linking](../../../src/registry/repositories.ts) pins the canonical target of each explicit
   `--repo` before locking. Inside one registry update, `project add` prepares the project record
   and applies the same mapping checks as `link`. Revalidate the project and every supplied path,
   including aliases, against that snapshot. Index mappings by canonical path so duplicates collapse
   without scanning the registry for every input. A conflict rejects the entire update. Unlink
   removes one association without requiring a working policy or deleting project data.
3. [Named resolution](../../../src/registry/bindings.ts) reads one validated snapshot. It rejects
   missing paths, canonical paths redirected through new aliases and a policy that now selects a
   different root. It checks only the selected project on disk. Listing and showing stored records
   still work if a checkout has moved.
4. [Diagnostics](diagnostics.md) can compare stored paths with client arguments. After any client
   input, Lore verifies the selected paths before starting a probe. The child independently binds
   the asserted root read-only. If verification fails, the probe stays untested; no other project,
   client setting or launch directory supplies a fallback.

`--workspace` uses the same records through the
[workspace resolver](configuration.md#resolution-contract) for status or server startup. Registry
changes apply to new commands and sessions. A running server keeps its original binding. Launches
with `--config` do not read the registry.

## Storage and conflicts

[Location checks](../../../src/registry/location.ts) inspect directory components and reject
symlinks, Git checkout markers and unsafe storage. `init` can create missing directories. It cannot
know about unregistered documentation roots; choose storage outside all project trees. Registration
and linking check for overlap using directory boundaries.

[Readers](../../../src/registry/storage.ts) check the file type, owner, mode, link count and size.
They compare the opened descriptor and path with the original snapshot, bound the actual read and
[validate](../../../src/registry/validation.ts) the full graph into immutable, sorted records.
Registry validation checks stored path syntax without following every path. Operations that use a
binding recheck its current meaning.

Writers acquire `projects.lock` exclusively before reading current state. A competing writer fails
immediately. Unchanged operations preserve the published file. For a change:

1. Validate the proposed snapshot and encoded byte count.
2. Create a private staging file in the same directory, write all bytes and flush the file.
3. Recheck directory, lock and staging identity. [Publish](../../../src/registry/publication.ts) a
   new registry by exclusive hard link, or recheck the previous snapshot and replace it by rename.
4. Release only owned staging and lock entries. A hard interruption can leave either behind.

Readers do not take the writer lock. A concurrent change can produce a retryable conflict, including
the short two-link window during initialization. Publication assumes a trusted local filesystem with
POSIX permissions, hard links and same-directory rename. The lock coordinates Lore writers only. An
external change between the last check and rename, hostile directory swaps or power loss are outside
the guarantee. File flushing does not guarantee durable directory entries.

[Publication tests](../../../src/registry/publication.test.ts) inject failures and competing
changes. [Process tests](../../../tests/integration/registry.test.ts) verify persistence and writer
contention; [isolation tests](../../../tests/isolation/registryIsolation.test.ts) check independent
homes and denied bindings. See [recovery](../guides/registry-recovery.md) before retrying an
interrupted operation.
