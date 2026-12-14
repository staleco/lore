# Select a project from a workspace

Use a checkout directory or an existing directory inside it to select the project's documentation.
The developer or launcher supplies the absolute path. Lore does not infer it from the terminal, the
client's launch directory or a status snapshot.

## Verify a link

First [register Atlas and link the dashboard](manage-projects.md). From the Lore checkout,
substitute the absolute path to an existing dashboard directory:

```sh
pnpm lore status --workspace /example/dashboard/src
```

Expect `Project: atlas`, `Registry binding: verified`, five tools and `Probe mode: read-only`. The
command checks the stored policy and documentation root. It does not change the mapping or the
client's active project.

## Start a server

```sh
node src/mcp/server.ts --workspace /example/dashboard/src
```

The server waits silently for [stdio messages](local-mcp-server.md#exchange-messages). It serves the
documentation tree registered for Atlas, even if the dashboard has its own `docs/` directory. An
alias can identify the same checkout. Each separate worktree needs its own link.

Workspace sessions start read-only. Only a project registered with `project add --read-write` can
also accept `--read-write` at launch. Edits then affect the registered documentation checkout. Stop
and restart the server to apply a mapping, policy or access change.

## Resolve a failure

- **No project linked:** check the intended home and `lore project list`. A nested checkout with a
  `.git` directory or worktree file stops lookup. With the installed CLI, run
  `lore link ID --repo "$PWD"` from the intended checkout root, substituting the verified ID. Then
  retry `lore status --workspace "$PWD"`. You can also
  [link multiple checkouts](manage-projects.md#link-two-checkouts) by absolute path.
- **Conflicting mappings:** inspect the relevant `project show ID` records privately. Within one
  checkout, links on the path to the workspace must agree. Unlink only an unintended association.
- **Changed location:** verify the canonical checkout, policy and root. Try the original directory
  rather than a shortcut crossing two checkouts. Follow [registry recovery](registry-recovery.md)
  for moved or missing paths.
- **Write request rejected:** restart read-only and check the registered mode.

See the [resolution rules](../architecture/configuration.md#resolution-contract). For a launcher
that cannot supply a trusted workspace, use an independently verified
[explicit policy](local-mcp-server.md#prepare-a-read-only-project).
