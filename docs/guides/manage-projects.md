# Register a project and link repositories

Use the [installed CLI](../reference/cli.md#cli-setup) or substitute `pnpm lore` from the Lore
checkout. These examples use an Atlas project with a
[policy and documentation directory](local-mcp-server.md#prepare-a-read-only-project) and a separate
dashboard checkout. Substitute existing absolute paths. The commands update your private
[registry](../reference/registry.md) outside those checkouts. See
[understand and edit the registry](registry-design.md) for how the registry schema works and how to
edit `projects.json` directly.

## Register once

Before registering a new project, you can scaffold and validate its
[`lore.config.json`](../reference/lore-config.md) offline without touching the registry:

```sh
lore policy template --docs-root ./docs > /example/atlas/lore.config.json
lore policy check --config /example/atlas/lore.config.json
lore docs check --config /example/atlas/lore.config.json
```

If the [optional Charm TUI](../reference/cli.md#interactive-tui-command) is built, you can run
`lore tui onboard` for a guided interactive wizard with live `lore policy check` validation that
previews the exact command and delegates writes to Lore's atomic CLI. Or run the non-interactive
commands directly:

```sh
lore init
lore project add atlas --config /example/atlas/lore.config.json \
  --repo /example/atlas --repo /example/dashboard
lore status --workspace /example/dashboard
```

Expect `Project: atlas` and a read-only probe with five tools. Registration records the root from
the policy; use `--root /example/atlas/docs` to assert it. Include the policy checkout explicitly if
it should have workspace access too. Omit `--repo` to register only the policy.

## Link two checkouts

```sh
lore link atlas --repo /example/atlas --repo /example/dashboard
lore project list
lore project show atlas
```

Use `link` for an existing project. If you already linked both directories above, the command
reports that they are already linked. Expect `atlas` with two associations. `show` displays local
paths, so keep its output private. From another checkout's root, `lore link atlas --repo "$PWD"`
adds that directory. Your shell expands `"$PWD"`; Lore records the exact directory, even if you are
in a subdirectory.

## Retry a batch

`project add` and `link` save all requested changes together. Repeating a path or using an alias for
the same directory creates just one link. A retry can add missing links without dropping any others.
For an existing ID, `project add` requires the same policy, root and access preference. Use `link`
to add checkouts without restating those settings.

If a directory is missing or claimed by a different project, none of the batch is saved. Check each
path and run `lore status --workspace PATH` to identify its active binding. Review the stored paths
with `lore project show ID`, correct the request and retry. A
[workspace check](workspace-selection.md) still rejects ambiguous mappings across nested paths.

## Remove one association

```sh
lore unlink --repo /example/dashboard
lore project show atlas
```

Only the dashboard link is removed. The project, both checkouts and their documents remain
available. To transfer a mapping, check its current owner, unlink it, then link the directory to the
intended project. These are two separate updates. For a missing or moved directory, follow
[registry recovery](registry-recovery.md).

## Remove a project

```sh
lore project remove atlas
lore project remove atlas --unlink
```

`project remove` refuses to remove a project that still has linked repositories so you cannot
accidentally orphan workspace links. Unlink its repositories first, or pass `--unlink` to remove the
project and all of its repository mappings in one atomic update. Removal succeeds if the project ID
is already absent, works even if the policy or checkouts moved or were deleted, and never touches
files inside your repositories.

## Edit the registry in your editor

```sh
VISUAL="code --wait" lore edit
```

`lore edit` opens a private temporary copy of `projects.json` in `VISUAL` or `EDITOR` without
holding `projects.lock`. On exit `0`, Lore validates the full schema, rejects concurrent edits,
skips rewriting if nothing changed and publishes atomically with mode `0600`. See
[understand and edit the registry](registry-design.md) for the schema rules.
