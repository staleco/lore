# Share documentation across repositories on your Mac

Install Lore [once for your Mac account](../../README.md#quick-start). Then register **one Lore
project per set of shared docs**. For example, the frontend, backend and mobile app might each be
separate Git repositories, but all three need the same decisions and setup notes. Give them one Lore
project ID, `project-1`. Give a second group its own ID, `project-2`.

| Lore project | Repositories that use the docs  | Where the Markdown lives               |
| ------------ | ------------------------------- | -------------------------------------- |
| `project-1`  | `frontend`, `backend`, `mobile` | `~/Code/project-1/documentation/docs/` |
| `project-2`  | `website`, `api`, `dashboard`   | `~/Code/project-2/documentation/docs/` |

Each `documentation/` folder owns a `lore.config.json` policy alongside `docs/`. It can be a
separate repository or one of your existing code repositories. The other repositories need no
copies. Each developer links their own local paths in one private `projects.json` file. Share the
policy and Markdown with teammates through the owning repository.

## Prepare the folders

This is the layout **after** setup. `~` means your home folder. The two grouping folders under
`Code/` are just for convenience; only the paths you link matter.

```text
~/Code/
├── project-1/
│   ├── documentation/
│   │   ├── lore.config.json
│   │   └── docs/hello.md
│   ├── frontend/
│   ├── backend/
│   └── mobile/
└── project-2/
    ├── documentation/
    │   ├── lore.config.json
    │   └── docs/hello.md
    ├── website/
    ├── api/
    └── dashboard/
```

For existing repositories, use their actual paths and omit any `--repo` you don't need. To try the
example from scratch, first check that these names and IDs are unused. In Terminal (zsh), create
ordinary folders for practice. No Git setup is required:

```sh
mkdir -p "$HOME/Code/project-1"/{documentation,frontend,backend,mobile}
mkdir -p "$HOME/Code/project-2"/{documentation,website,api,dashboard}
```

Already completed the README quick start? Keep Project 1's files. The commands above create any
missing folders. Repeat `project add` below to add the remaining links.

Choose one route: follow the CLI steps below or [create the files by hand](registry-design.md). Both
finish with the same [two-project check](#check-both-projects).

## Register once

Start with Project 1. Run `lore init` **inside the documentation owner**, once per project. On the
development checkout, this creates a missing `lore.config.json`, the default `docs/` folder and your
private registry. It uses the exact current directory and preserves existing files. For a custom
`docsRoot`, create the configured directory yourself. To prepare only the registry, use
`lore init --registry-only` from anywhere.

**Using the `v0.1.0` release tag?** Its `lore init` only prepares the registry. Follow the
[manual project file steps](registry-design.md#create-the-project-files) for both projects, run
`lore init` once and continue with the `project add` commands. The development checkout can also
report `0.1.0`; check which checkout you installed.

```sh
cd "$HOME/Code/project-1/documentation" && lore init
```

In your editor, create `docs/hello.md` with the single line `Hello from Project 1`. For an existing
project, you can use a document you already know instead. Review the
[policy](../reference/lore-config.md) before registering: the starter includes visible Markdown
under `docs/` with no exclusions. Add private subtrees to `excludedPaths`. Check the files:

```sh
lore policy check --config "$HOME/Code/project-1/documentation/lore.config.json"
lore docs check --config "$HOME/Code/project-1/documentation/lore.config.json"
```

Register the policy and link all four directories. `--config` tells Lore where to find the policy;
each `--repo` names a folder from which you want to use those docs. Include the owner itself if you
want to work from there too.

```sh
lore project add project-1 \
  --config "$HOME/Code/project-1/documentation/lore.config.json" \
  --repo "$HOME/Code/project-1/documentation" \
  --repo "$HOME/Code/project-1/frontend" \
  --repo "$HOME/Code/project-1/backend" \
  --repo "$HOME/Code/project-1/mobile"
lore status --workspace "$HOME/Code/project-1/frontend"
lore read hello.md --workspace "$HOME/Code/project-1/backend"
```

Expect `Project: project-1` and a read-only probe with five tools. The backend read prints
`Hello from Project 1`, even though the file lives in `documentation/docs/`. If you only need
`--project project-1`, you can omit all `--repo` flags. To preview registration interactively, use
the [optional onboarding wizard](charm-tui.md#onboard-or-link-a-project-with-lore-tui-onboard).

## Add Project 2

Use the same Lore installation and registry. Initialize the **second** documentation owner:

```sh
cd "$HOME/Code/project-2/documentation" && lore init
```

Create `docs/hello.md` here with `Hello from Project 2`. Review the second policy and register its
repositories under a different ID:

```sh
lore policy check --config "$HOME/Code/project-2/documentation/lore.config.json"
lore docs check --config "$HOME/Code/project-2/documentation/lore.config.json"
```

```sh
lore project add project-2 \
  --config "$HOME/Code/project-2/documentation/lore.config.json" \
  --repo "$HOME/Code/project-2/documentation" \
  --repo "$HOME/Code/project-2/website" \
  --repo "$HOME/Code/project-2/api" \
  --repo "$HOME/Code/project-2/dashboard"
```

## Check both projects

```sh
lore project list
lore project show project-1
lore project show project-2
```

With just these examples, `list` reports `Projects: 2 · Repositories: 8` (three code folders plus
the documentation owner for each project). `show` includes local paths; keep that output private.
Now read the same filename from each group:

```sh
lore read hello.md --workspace "$HOME/Code/project-1/mobile"
lore read hello.md --workspace "$HOME/Code/project-2/api"
lore read hello.md --project project-1
```

Expect `Hello from Project 1`, `Hello from Project 2`, then `Hello from Project 1` again. You can
[switch projects or use both at once](workspace-selection.md) without changing any links.

## Link two checkouts

```sh
lore link project-1 --repo "$HOME/Code/project-1/frontend" --repo "$HOME/Code/project-1/backend"
lore project show project-1
```

Use `link` for an existing project. Repeating the example reports that both are already linked. To
add a new repository later, open Terminal at its root and run `lore link project-1 --repo "$PWD"`.
Your shell expands `"$PWD"` to that exact directory, even if you are in a subdirectory.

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
lore status --workspace "$HOME/Code/project-2/dashboard"
lore unlink --repo "$HOME/Code/project-2/dashboard"
lore project show project-2
```

Only the dashboard link is removed. To transfer it to Project 1, follow the unlink with
`lore link project-1 --repo "$HOME/Code/project-2/dashboard"`. Check `status` again and restart
affected sessions. These are separate updates; the folder is unlinked between them. Neither
operation moves files. For a missing or moved directory, follow
[registry recovery](registry-recovery.md).

## Remove a project

```sh
lore project remove project-1
lore project remove project-1 --unlink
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
