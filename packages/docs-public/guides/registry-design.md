# Set up Lore files by hand on macOS

You need **one private registry per Mac account** and **one policy per shared documentation
folder**. If you already used [the CLI walkthrough](manage-projects.md), these files exist. Use this
guide to inspect them or to create them yourself instead.

Use the CLI (`lore init`, `lore project add` and `lore link`) for normal setup. Use this guide to
inspect the files or to create them yourself.

- [Find your home folder](#find-your-home-folder)
- [Create the project files](#create-the-project-files)
- [Create the private registry](#create-the-private-registry)
- [Verify permissions and links](#verify-permissions-and-links)
- [Edit the file directly](#edit-the-file-directly)
- [Why the schema uses two flat tables](#why-the-schema-uses-two-flat-tables)
- [Why both policyPath and docsRoot are stored](#why-both-policypath-and-docsroot-are-stored)
- [Why validation and storage are strict](#why-validation-and-storage-are-strict)
- [Why a repository belongs to only one project](#why-a-repository-belongs-to-only-one-project)
- [Editing ergonomics trade-offs](#editing-ergonomics-trade-offs)

## Find your home folder

In Finder, press **Shift-Command-H** to open your home folder. Press **Shift-Command-.** to show
hidden items, or **Shift-Command-G** and enter `~/.config/lore` to open that folder once it exists.
In Terminal, run:

```sh
echo "$HOME"
echo "${XDG_CONFIG_HOME:-$HOME/.config}/lore"
```

The first line is your home directory. In shell commands, `~` and `"$HOME"` refer to that folder.
The second line is where Lore looks for its registry. If `XDG_CONFIG_HOME` is set to an absolute
path, it replaces `~/.config` throughout this guide. The default layout with the
[checkout installer](../reference/cli.md#source-checkout) is:

```text
~/
├── .local/bin/
│   ├── lore                 CLI link created by the checkout installer
│   └── .lore-link.json      private installation receipt
├── .config/lore/
│   └── projects.json        your private list of projects and linked folders
└── Code/
    ├── lore/                the Lore checkout (not needed with npm)
    ├── project-1/
    │   └── documentation/
    │       ├── lore.config.json
    │       └── docs/hello.md
    └── project-2/
        └── documentation/
            ├── lore.config.json
            └── docs/hello.md
```

With [npm](../reference/cli.md#npm-on-intel-macos), `lore` and `lore-mcp` live under
`$(npm prefix -g)/bin` instead, with no `.lore-link.json` or `Code/lore/` folder. Let your chosen
installer manage the executable links. The registry goes in the hidden `.config/lore` folder, never
directly in your home folder or in a repository. No additional preferences file is required.

## Create the project files

1. [Prepare the example folders](manage-projects.md#prepare-the-folders), including the code
   repositories. For a real team project, use its existing policy and docs when available.
2. Create the two documentation directories:

   ```sh
   mkdir -p "$HOME/Code/project-1/documentation/docs"
   mkdir -p "$HOME/Code/project-2/documentation/docs"
   ```

3. In a plain-text editor, save the
   [complete policy JSON](../reference/lore-config.md#complete-example) as `lore.config.json` **next
   to** each `docs/` folder. Keep `"docsRoot": "./docs"` for both: each policy resolves that path
   from its own folder. Review exclusions. To use Terminal, open each new file in turn with `nano`,
   paste the JSON, press **Control-O**, **Return**, then **Control-X**. Keep the `.json` extension
   without adding `.txt`.

   ```sh
   nano "$HOME/Code/project-1/documentation/lore.config.json"
   nano "$HOME/Code/project-2/documentation/lore.config.json"
   ```

4. Create `hello.md` in each `docs/` directory. Enter `Hello from Project 1` in the first and
   `Hello from Project 2` in the second. Save as plain text using the same keys.

   ```sh
   nano "$HOME/Code/project-1/documentation/docs/hello.md"
   nano "$HOME/Code/project-2/documentation/docs/hello.md"
   ```

5. Check both policies before linking anything. Each command should report a successful read-only
   probe. Fix any errors first.

   ```sh
   lore doctor --config "$HOME/Code/project-1/documentation/lore.config.json"
   lore doctor --config "$HOME/Code/project-2/documentation/lore.config.json"
   ```

## Create the private registry

First check for existing files. Keep the same Terminal window open for the next steps:

```sh
config="${XDG_CONFIG_HOME:-$HOME/.config}"
ls -ld "$config" "$config/lore" "$config/lore/projects.json"
```

`No such file or directory` is expected for missing items on a new Mac. If `projects.json` exists,
**keep it**. Use [validated editing](#edit-the-file-directly) to add just the missing records, or
follow [recovery](registry-recovery.md) if the existing file is invalid. Never paste the whole
example over another registry.

For a new registry, use an absolute location outside Git checkouts with no symlinks. You must own
the configuration parent and it must not be writable by other users or groups. Stop if an existing
path fails the [storage requirements](../reference/registry.md#storage-requirements).

```sh
(umask 077 && mkdir -p "$config/lore")
ls -ld "$config/lore"
```

Check for `drwx------` (mode `0700`) and your username. The temporary `umask` makes newly created
folders private. Now open the **missing** file with private defaults:

```sh
(umask 077 && nano "$config/lore/projects.json")
```

Paste the JSON below. **Replace every `/example-user` with the actual output of `echo "$HOME"`**
before saving. JSON does not expand `~`, `$HOME` or `$PWD`. Use real absolute paths; `pwd -P` in
each folder shows its physical path. Save with **Control-O**, **Return**, then **Control-X**.

### Complete two-project registry

```json
{
	"schemaVersion": 1,
	"discovery": "explicit",
	"projects": [
		{
			"id": "project-1",
			"policyPath": "/example-user/Code/project-1/documentation/lore.config.json",
			"docsRoot": "/example-user/Code/project-1/documentation/docs",
			"readOnly": true
		},
		{
			"id": "project-2",
			"policyPath": "/example-user/Code/project-2/documentation/lore.config.json",
			"docsRoot": "/example-user/Code/project-2/documentation/docs",
			"readOnly": true
		}
	],
	"repositories": [
		{ "path": "/example-user/Code/project-1/backend", "projectId": "project-1" },
		{ "path": "/example-user/Code/project-1/documentation", "projectId": "project-1" },
		{ "path": "/example-user/Code/project-1/frontend", "projectId": "project-1" },
		{ "path": "/example-user/Code/project-1/mobile", "projectId": "project-1" },
		{ "path": "/example-user/Code/project-2/api", "projectId": "project-2" },
		{ "path": "/example-user/Code/project-2/dashboard", "projectId": "project-2" },
		{ "path": "/example-user/Code/project-2/documentation", "projectId": "project-2" },
		{ "path": "/example-user/Code/project-2/website", "projectId": "project-2" }
	]
}
```

## Verify permissions and links

```sh
ls -ld "$config/lore" "$config/lore/projects.json"
lore project list
lore status --workspace "$HOME/Code/project-1/frontend"
lore status --workspace "$HOME/Code/project-2/api"
```

Look for your username, `drwx------` on `lore/` and `-rw-------` (`0600`) on `projects.json`. If the
modes differ on the private directory and regular file you just created, check ownership and rule
out links before correcting them with `chmod 700 "$config/lore"` and
`chmod 600 "$config/lore/projects.json"`. Leave the shared configuration parent alone.

`list` validates the registry structure, even if a path is offline. The two `status` commands also
check the actual paths; expect `Project: project-1` and `Project: project-2`. Finish by
[reading both sample documents](manage-projects.md#check-both-projects). The file already registers
both projects, so you can skip `init` and `project add`.

## Edit the file directly

For an existing valid registry, run `VISUAL=nano lore edit` or `lore edit` with your configured
`VISUAL` or `EDITOR` (including quoted paths and flags like `code --wait`). Lore stages a private
`0600` copy in a `0700` temporary directory without holding `projects.lock`, validates the schema
and uniqueness on exit `0`, rejects concurrent updates, skips rewriting on no-op and publishes
atomically with mode `0600`.

When adding another project, append one object to `projects` and one entry per linked folder to
`repositories`. Match each `projectId` to the new `id`. Keep these rules intact:

- **Strict JSON:** no comments, trailing commas, duplicate keys or unknown fields.
- **Canonical absolute paths:** use real, resolved directory paths (no `~`, relative segments or
  symlinks).
- **Private permissions:** [check the modes and links](#verify-permissions-and-links) after saving.
- **Restart active client sessions:** if you reassign a repository that is already open in OpenCode,
  end those conversations and restart OpenCode before starting fresh chats. See
  [keep projects separate](opencode-adapter.md#keep-projects-separate).

## Why the schema uses two flat tables

`projects.json` is organized like a small normalized two-table database rather than a nested tree:

- **`projects`** (unique keys: `id`, `policyPath`) defines _what a knowledge base is_: its policy,
  pinned documentation root and machine-local `readOnly` preference.
- **`repositories`** (unique key: `path`, foreign key: `projectId` → `projects.id`) defines _which
  local directories belong to which project_.

Keeping `repositories` separate from `projects` gives Lore four properties:

1. **One folder maps to at most one project.** In a nested `"repositories": [...]` array under each
   project, it is easy to paste the same checkout under two projects by mistake. With a flat list
   sorted by `path`, [registry validation](../../../src/registry/validation.ts) enforces path
   uniqueness and valid `projectId` references in one pass.
2. **Lookup matches runtime startup.** When an assistant opens `~/Code/project-2/dashboard/src`,
   Lore only receives that directory path, not a project ID.
   [Project resolution](../../../src/projects/resolveProject.ts) reads one validated snapshot, walks
   upward from the workspace to the first `.git` marker (so an unlinked nested repository cannot
   inherit an outer folder's link), finds the matching `path` row in `repositories`, and then loads
   that single `projectId` from `projects`.
3. **Offline projects do not break active ones.** Lore checks disk paths only for the selected
   project. A moved or deleted unrelated checkout stays listed without disrupting other workspaces.
4. **Clean unlinking.** Removing a moved or deleted checkout touches one row in `repositories`
   without needing the project's policy file to be readable.

Keeping both tables in one file outside your repositories follows
[ADR 0004](../../../docs/decisions/0004-ownership.md) and
[ADR 0008](../../../docs/decisions/0008-project-registry.md): checkout paths and access preferences
belong to your workstation, and storing projects and links together allows atomic validation and
replacement without dangling references across files.

## Why both `policyPath` and `docsRoot` are stored

Even though `lore.config.json` already declares `"docsRoot": "./docs"`, storing the resolved
canonical `docsRoot` in `projects.json` is an intentional safety check against silent redirection:

- `lore.config.json` lives inside a repository, so pulling changes, switching branches or reviewing
  a pull request can alter it.
- If the registry stored only `policyPath`, a policy edit changing `docsRoot` to another directory
  would silently redirect Lore to serve a different tree on your workstation.
- On every startup, Lore re-resolves `policyPath` and verifies that it still resolves to the exact
  pinned `docsRoot` you approved when registering the project. It also verifies that `policyPath`
  stays outside `docsRoot` so the policy itself is never served or edited as Markdown.

## Why validation and storage are strict

Every command validates the entire file before using any entry
([registry architecture](../architecture/registry.md)):

- **Exact field names:** unknown or missing keys are rejected so typos (for example `"readonly"`
  instead of `"readOnly"`) fail loudly instead of being silently ignored.
- **Storage separation:** Lore rejects any `policyPath`, `docsRoot` or mapped repository `path` that
  overlaps the registry directory itself, preventing private configuration from being served as
  documentation.
- **Bounded limits:** the registry is capped at 1 MiB, 1,024 projects and 4,096 repository links so
  reads stay fast and memory-bounded.
- **Explicit versioning and preferences:** `schemaVersion: 1` is independent of Lore's package
  version so older versions reject unknown future formats cleanly. Both discovery modes require a
  link for workspace access. [Assisted discovery](../reference/registry.md#discovery-preference) can
  suggest a new link when enabled.
- **Atomic writes and `0600` mode:** CLI updates acquire `projects.lock`, write and flush a staging
  file in the same directory, and replace `projects.json` atomically so an interrupted write cannot
  corrupt it. Mode `0600` protects local paths and trust mappings from other accounts on the
  machine.

## Why a repository belongs to only one project

Under [ADR 0005](../../../docs/decisions/0005-isolation.md) and
[ADR 0009](../../../docs/decisions/0009-workspace-selection.md), a single repository directory
cannot be listed under multiple projects:

- **Unambiguous automatic selection:** when OpenCode opens a directory, the plugin receives only
  that workspace path. If one folder mapped to both `project-1` and `project-2`, Lore would have to
  guess a default (risking disclosure of private category names and conventions during MCP
  initialization) or prompt you to switch projects manually.
- **One server equals one project and policy:** each Lore MCP server fixes one `docsRoot`, one
  policy (exclusions, limits, conventions, ADR numbering) and one access mode for its lifetime. Its
  MCP tools intentionally accept no `project` parameter so an assistant cannot switch projects
  mid-session or write into the wrong checkout.
- **No cross-project collisions or leaks:** two projects can legitimately contain the same relative
  path (such as `decisions/0004-ownership.md`) with completely different rules. Keeping one project
  per session avoids path collisions and keeps unrelated project context out of the conversation.

### Monorepos and shared repositories

- **Monorepo with distinct app folders (supported today):** you can link subdirectories to different
  projects (for example `~/Code/monorepo/apps/frontend` → `project-1` and
  `~/Code/monorepo/apps/website` → `project-2`), as long as the parent `~/Code/monorepo` itself is
  not linked. Linking both a parent and a child to different projects creates an ancestor conflict,
  which Lore rejects.
- **One shared repository needing two knowledge bases (not implemented):** if a shared library truly
  needs access to two documentation projects at once (for example company standards and a product
  knowledge base), supporting it safely would require a new design decision after MVP 6—such as
  launching one isolated read-only MCP server per linked project with distinct server prefixes,
  rather than merging two roots inside one server.

## Editing ergonomics trade-offs

The current schema prioritizes lookup speed, uniqueness guarantees and fail-closed validation over
hand-editing convenience:

- **`lore edit` on schema version 1 (implemented):** opens a staged copy of `projects.json` in
  `VISUAL` or `EDITOR`, validates the schema, uniqueness and storage separation before publishing
  atomically with mode `0600`, and detects concurrent edits. Newly typed paths are verified on disk
  when probed or bound so offline checkouts do not block saving.
- **Introduce a grouped schema (`schemaVersion: 2`, post-MVP proposed idea):** group repository
  paths under each project for easier manual reading, which would require a new ADR plus migration,
  downgrade and cross-project uniqueness rules.
