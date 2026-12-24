# Switch between projects

After [registering both projects](manage-projects.md), choose the docs you want for each command.
There is no global active project. **Switching does not require editing `projects.json`, unlinking a
repository or running `init` again.**

## Choose by name from anywhere

```sh
lore project list
lore read hello.md --project project-1
lore read hello.md --project project-2
```

The first read prints `Hello from Project 1`; the second prints `Hello from Project 2`. This also
works from an unlinked folder. For example, while working in Project 1's frontend you can consult
Project 2's docs with `lore list --project project-2` without changing the frontend's link.

## Choose by folder

In one Terminal tab:

```sh
cd "$HOME/Code/project-1/frontend"
lore status --workspace "$PWD"
lore read hello.md --workspace "$PWD"
```

In a second tab, or in the same tab to switch:

```sh
cd "$HOME/Code/project-2/api"
lore status --workspace "$PWD"
lore read hello.md --workspace "$PWD"
```

`cd` changes the shell's directory. `--workspace "$PWD"` passes that directory to Lore explicitly.
The first tab can keep reading Project 1 while the second reads Project 2. For `list`, `search` and
`read`, use exactly one of `--workspace` and `--project`. A bare `lore status` checks only the
installation.

## Verify a link

You can also pass an absolute path without changing directories:

```sh
lore status --workspace "$HOME/Code/project-1/backend"
```

Expect `Project: project-1`, `Registry binding: verified`, five tools and `Probe mode: read-only`.
The command checks the stored policy and documentation root. It does not change the mapping or the
client's active project.

## Use different folders in one repository

For a monorepo with these two existing app folders, leave `~/Code/monorepo` and `apps/` unlinked:

```sh
lore link project-1 --repo "$HOME/Code/monorepo/apps/frontend"
lore link project-2 --repo "$HOME/Code/monorepo/apps/website"
```

Open the relevant app folder as your workspace. Within the same checkout, a parent link to a
different project makes selection ambiguous. A single folder can belong to only one project. To
change that association permanently, [transfer its link](manage-projects.md#remove-one-association).

## Switch in the terminal UI or an MCP client

For first-time setup, [connect your assistant and verify both projects](local-mcp-server.md).

- **[Charm TUI](charm-tui.md) (checkout only):** open `lore tui --project project-1`. Quit with `q`,
  then run `lore tui --project project-2`, or open the second browser in another terminal.
- **Workspace-aware client:** open the linked folder for the other project and start a fresh session
  there. For the experimental OpenCode plugin (checkout only), follow
  [keep projects separate](opencode-adapter.md#keep-projects-separate).
- **Fixed MCP launch:** change the launcher's `--workspace` path (or its explicit `--config` policy)
  and restart the server. A running server stays with the project it started with; changing
  directories or running a CLI probe cannot redirect it.

## Start a server

This is only for testing the server by hand. Your MCP client normally launches it for you. With npm,
run one command per terminal (from a Lore checkout, replace `lore-mcp` with
`node src/mcp/server.ts`):

```sh
lore-mcp --workspace "$HOME/Code/project-1/frontend" --read-only
```

```sh
lore-mcp --workspace "$HOME/Code/project-2/api" --read-only
```

Each server waits silently for [stdio messages](local-mcp-server.md#exchange-messages). The first
serves Project 1's registered docs, even if the frontend has its own `docs/` directory. An alias can
identify the same checkout. Each separate worktree needs its own link.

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
