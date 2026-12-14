# Register a project and link repositories

Use the [pinned tools](../../CONTRIBUTING.md#local-setup) from a Lore checkout. These examples use
an Atlas project with a
[policy and documentation directory](local-mcp-server.md#prepare-a-read-only-project) and a separate
dashboard checkout. Substitute existing absolute paths. The commands update your private
[registry](../reference/registry.md) outside those checkouts.

## Register once

```sh
pnpm lore init
pnpm lore project add atlas --config /example/atlas/lore.config.json
pnpm lore status --project atlas
```

Expect a verified registry binding and a read-only probe with five tools. Registration records the
root resolved from the policy; use `--root /example/atlas/docs` on `project add` to assert it.
Repeating the same registration is safe. A different policy or access preference for an existing ID
is a conflict.

## Link two checkouts

```sh
pnpm lore link atlas --repo /example/atlas
pnpm lore link atlas --repo /example/dashboard
pnpm lore project list
pnpm lore project show atlas
```

Expect `atlas` with two repository associations. `show` displays stored local paths, so keep its
output private. Each link records a directory you explicitly designate. Lore neither writes a link
file to that directory nor chooses a project from your current directory. Use
[`--workspace` to select a linked checkout](workspace-selection.md) or supply an explicit `--config`
when [starting the MCP server](local-mcp-server.md).

## Remove one association

```sh
pnpm lore unlink --repo /example/dashboard
pnpm lore project show atlas
```

Only `/example/atlas` should remain linked. The project, both checkouts and their documents remain
available. To transfer a mapping, check its current owner, unlink it, then link the directory to the
intended project. These are two separate updates. For a missing or moved directory, follow
[registry recovery](registry-recovery.md).
