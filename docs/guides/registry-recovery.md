# Recover a local registry

Start with the [storage location and permissions](../reference/registry.md#storage-requirements).
Confirm the intended developer home and `XDG_CONFIG_HOME` before initializing anything. An
unexpectedly empty registry can mean a different configuration directory.

## Interrupted or conflicting update

1. Let any active writer finish. `projects.lock` is exclusive. Lore never expires it based on age.
2. Run `pnpm lore project list` and `pnpm lore project show atlas` with the intended ID. Readers can
   inspect a valid registry even while a lock exists. A failure during cleanup can occur after
   publication; inspect the result before retrying.
3. If a lock persists, establish that no process is writing and verify ownership. Preserve a private
   copy of the current registry before manual recovery. Only the developer should move aside a
   confirmed abandoned lock or `.projects-*.tmp` entry. Never promote an unknown temporary file or
   remove an entry belonging to another writer.
4. During first initialization an interruption can leave the staging name and `projects.json` as
   hard links to one file. Lore rejects multiple links. Verify both names, owner and file identity
   before removing only the confirmed abandoned staging name. If uncertain, restore a known good
   private copy instead.
5. Retry the original operation, then inspect the selected record and run
   `pnpm lore status --project atlas`.

## Invalid, unsafe or newer registry

`init` does not repair a damaged file. Stop writers and preserve the original privately. Check the
owner, links, modes and [format](../reference/registry.md). For a newer schema, use compatible
software. For corruption, restore a verified complete snapshot with the required private permissions
or rebuild in a fresh private configuration directory using
[explicit registrations](manage-projects.md). Verify the rebuilt entries before switching
configuration locations. Keep unrelated settings intact.

## Recover saved learning progress

Saved learning progress lives outside `projects.json` under `progress/<projectId>.json` (see the
[registry format](../reference/registry.md#optional-local-learning-progress)).
`lore skill progress show`, `record` and `remove` fail closed when the file is corrupt, oversized or
uses a newer schema version; they never rewrite it.

1. Stop active Lore writers and confirm the intended project ID and configuration directory. An
   active `.progress-<projectId>.lock` means another process is writing; Lore never expires locks by
   age. Preserve a private copy if needed. Only the developer should move aside a confirmed
   abandoned lock.
2. Preview cleanup with `lore skill progress clear --project <id>`. Readable progress reports its
   topic count; an owned unreadable, oversized or newer-schema file is reported as unreadable.
3. Confirm removal with `lore skill progress clear --project <id> --apply`. Under the per-project
   lock, Lore validates ownership, regular-file type, mode `0600` and a single link before deleting
   only `<projectId>.json` and an empty `progress/` directory. It leaves `projects.json` and other
   projects untouched. `--project ID --apply` also works for an orphaned progress file after
   `lore project remove`.
4. Symlinks, unsafe modes, hard links, foreign ownership and an active lock still fail closed. If
   cleanup still fails because of permissions or links, verify ownership and file identity before
   correcting them manually; never remove files by pattern. If uncertain, restore a known good
   private copy instead.

## Missing or moved checkout

Use `project show` to find the exact stored directory. `unlink --repo` accepts that path even if it
no longer exists. Link the new directory explicitly after verifying the project. Removing a mapping
does not repair a missing policy or authorize a different documentation root.

If a stored path now resolves to another directory, Lore rejects both `link` and `unlink` at that
path. Check the affected mappings before proceeding. Once the original path is missing or again
names the original checkout, retry `unlink` with the exact stored path.

For a moved policy, changed root or incorrect stored preference, use
`lore project remove ID --unlink` to drop the stale entry (even if its policy or checkouts are
already gone) and register it again from a verified binding, or update a valid registry with
`lore edit` (which validates the schema and publishes atomically without requiring offline checkouts
to exist on disk). A damaged or unsafe file still must be restored or rebuilt before `lore edit`
will open it. A direct `status --config` probe can check a trusted policy independently; it never
repairs or overrides a named registration.
