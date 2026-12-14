# Preview and restore the OpenCode adapter

**Preview only for installation.** The [compatibility record](../reference/client-compatibility.md)
lists the remaining live client checks. Run from a trusted Lore checkout with the
[pinned tools](../../CONTRIBUTING.md#local-setup), an [initialized registry](manage-projects.md) and
an existing OpenCode configuration directory.

## Preview the change

```sh
pnpm lore status --workspace /example/dashboard/src
pnpm lore install opencode
```

Substitute a linked local directory. The first command should report a verified binding and five
tools. The second checks the proposed global plugin location without writing. It reports a preview
or an actionable conflict. `install opencode --apply` currently exits `1` before any change.

The [planned live exercise](verify-opencode.md) requires a disposable harness and separate
authorization. A successful preview does not establish that OpenCode loaded the plugin.

The proposed plugin applies to every eligible local location, including future links. It uses
read-only access even for projects registered as writable. It leaves existing client settings and
registrations in place. No project-local configuration is needed.

## Check evidence

```sh
pnpm lore status --platform opencode --workspace /example/dashboard/src
```

Read the adapter, static registration, workspace, probe and connection lines separately. An owned
loader can exist without a static `mcp.servers` entry. Only
[client evidence](../reference/opencode.md#connection-evidence) can report a connection. A global
file may be overridden in the current location.

## Restore an owned adapter

Use the original checkout, configuration base and Node executable. Preview first:

```sh
pnpm lore restore opencode
```

For an authorized restoration, `pnpm lore restore opencode --apply` removes only the unchanged
loader and its receipt. An absent pair is a no-op. The client watches plugin files; check `/mcps` in
each affected location and confirm the baseline registrations. A filesystem change alone cannot
prove that an existing session has ended.

## Recover a conflict

Stop automatic changes if a file is modified, linked, replaced or missing its counterpart. Check the
intended configuration base and review `opencode/plugins/lore.ts` and `lore/opencode-plugin.json`
privately. Preserve developer edits. For a moved checkout, try the original trusted paths first. Do
not reconstruct receipts from untrusted files.

After interruption, confirm no writer is active. Follow the
[lock recovery procedure](registry-recovery.md). Check hidden `.lore-*.tmp` files in the plugin
directory and `.projects-*.tmp` files beside the receipt. Only a maintainer who can establish
ownership should reconcile leftovers or an incomplete pair. Repeat the preview and check other
plugins and settings before reconnecting.
