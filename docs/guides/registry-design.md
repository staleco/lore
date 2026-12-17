# Understand and edit the project registry

Lore stores your machine-local project bindings and repository links in one private file:

```text
~/.config/lore/projects.json
```

When `XDG_CONFIG_HOME` is set to an absolute path, Lore uses `$XDG_CONFIG_HOME/lore/projects.json`
instead. See the [registry reference](../reference/registry.md) for the full contract and
[manage projects](manage-projects.md) for the CLI commands (`lore project add`,
`lore project remove`, `lore link`, `lore unlink`, `lore edit`).

## Edit the file directly

Run `lore edit` to edit `projects.json` in your configured `VISUAL` or `EDITOR` (including quoted
paths and flags like `code --wait`). Lore stages a private `0600` copy in a `0700` temporary
directory without holding `projects.lock`, validates the schema and uniqueness on exit `0`, rejects
concurrent updates, skips rewriting on no-op and publishes atomically with mode `0600`.

You can also edit `projects.json` directly in an editor. A version 1 registry looks like this:

```json
{
	"schemaVersion": 1,
	"discovery": "explicit",
	"projects": [
		{
			"id": "atlas",
			"policyPath": "/example/atlas/lore.config.json",
			"docsRoot": "/example/atlas/docs",
			"readOnly": true
		}
	],
	"repositories": [
		{ "path": "/example/atlas", "projectId": "atlas" },
		{ "path": "/example/dashboard", "projectId": "atlas" }
	]
}
```

Keep these rules intact when saving manual edits:

- **Strict JSON:** no comments, trailing commas, duplicate keys or unknown fields.
- **Canonical absolute paths:** use real, resolved directory paths (no `~`, relative segments or
  symlinks).
- **Private permissions:** keep `~/.config/lore` at mode `0700` and `projects.json` at mode `0600`.
  If an editor resets permissions on save, restore them with
  `chmod 600 ~/.config/lore/projects.json`.
- **Validate immediately:** run `lore project list` or `lore status --workspace /example/dashboard`.
  Lore validates the entire file fresh on every invocation and reports invalid syntax or mappings.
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
   sorted by `path`, [registry validation](../../src/registry/validation.ts) enforces path
   uniqueness and valid `projectId` references in one pass.
2. **Lookup matches runtime startup.** When an assistant opens `/example/dashboard/src`, Lore only
   receives that directory path, not a project ID.
   [Project resolution](../../src/projects/resolveProject.ts) reads one validated snapshot, walks
   upward from the workspace to the first `.git` marker (so an unlinked nested repository cannot
   inherit an outer folder's link), finds the matching `path` row in `repositories`, and then loads
   that single `projectId` from `projects`.
3. **Offline projects do not break active ones.** Lore checks disk paths only for the selected
   project. A moved or deleted unrelated checkout stays listed without disrupting other workspaces.
4. **Clean unlinking.** Removing a moved or deleted checkout touches one row in `repositories`
   without needing the project's policy file to be readable.

Keeping both tables in one file outside your repositories follows
[ADR 0004](../decisions/0004-ownership.md) and [ADR 0008](../decisions/0008-project-registry.md):
checkout paths and access preferences belong to your workstation, and storing projects and links
together allows atomic validation and replacement without dangling references across files.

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
  version so older versions reject unknown future formats cleanly. `discovery: "explicit"` reserves
  space for future opt-in `"assisted"` discovery without changing the file format later.
- **Atomic writes and `0600` mode:** CLI updates acquire `projects.lock`, write and flush a staging
  file in the same directory, and replace `projects.json` atomically so an interrupted write cannot
  corrupt it. Mode `0600` protects local paths and trust mappings from other accounts on the
  machine.

## Why a repository belongs to only one project

Under [ADR 0005](../decisions/0005-isolation.md) and
[ADR 0009](../decisions/0009-workspace-selection.md), a single repository directory cannot be listed
under multiple projects:

- **Unambiguous automatic selection:** when OpenCode opens a directory, the plugin receives only
  that workspace path. If one folder mapped to both `atlas` and `meridian`, Lore would have to guess
  a default (risking disclosure of private category names and conventions during MCP initialization)
  or prompt you to switch projects manually.
- **One server equals one project and policy:** each Lore MCP server fixes one `docsRoot`, one
  policy (exclusions, limits, conventions, ADR numbering) and one access mode for its lifetime. Its
  MCP tools intentionally accept no `project` parameter so an assistant cannot switch projects
  mid-session or write into the wrong checkout.
- **No cross-project collisions or leaks:** two projects can legitimately contain the same relative
  path (such as `decisions/0004-ownership.md`) with completely different rules. Keeping one project
  per session avoids path collisions and keeps unrelated project context out of the conversation.

### Monorepos and shared repositories

- **Monorepo with distinct app folders (supported today):** you can link subdirectories to different
  projects (for example `/example/monorepo/apps/atlas` → `atlas` and
  `/example/monorepo/apps/meridian` → `meridian`), as long as the parent `/example/monorepo` itself
  is not linked. Linking both a parent and a child to different projects creates an ancestor
  conflict, which Lore rejects.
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
