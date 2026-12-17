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
