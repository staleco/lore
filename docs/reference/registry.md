# Registry format

**Development checkout.** `lore init --registry-only` creates `projects.json` in
`$XDG_CONFIG_HOME/lore` or `~/.config/lore` when `XDG_CONFIG_HOME` is unset or empty. Bare
`lore init` also [prepares the current project](cli.md#project-initialization). Use an absolute
registry location without `.`, `..` or `.git` components. Lore does not create a preferences file.
On the `v0.1.0` release tag, bare `lore init` initializes only the registry. See the
[management commands](cli.md#registry-commands) and [walkthrough](../guides/manage-projects.md).

## Storage requirements

- Use a private local directory outside checkouts and served trees. The configuration parent must
  belong to the effective user and must not be group- or world-writable. Storage paths may not
  traverse symlinks or contain a checkout marked by `.git`.
- The developer must own the `lore` directory (mode `0700`) and the regular, singly linked registry
  file (mode `0600`). Existing permissions are checked, never automatically changed.
- Use strict UTF-8 JSON up to 1 MiB including whitespace. Unknown fields, duplicate keys, comments,
  trailing commas, malformed input and unsupported versions are rejected. `init` preserves an
  existing valid registry and refuses to reset an invalid one.

## Schema version 1

All fields except `discovery` are required. `lore init` creates an empty registry with
`"discovery": "explicit"` and empty `projects` and `repositories` arrays. Here is a single project
with two links. For the
[complete two-project example](../guides/registry-design.md#complete-two-project-registry), keep
both projects and all their links in the same file. Replace `/Users/example` with your actual home
path.

```json
{
	"schemaVersion": 1,
	"discovery": "explicit",
	"projects": [
		{
			"id": "project-1",
			"policyPath": "/Users/example/Code/project-1/documentation/lore.config.json",
			"docsRoot": "/Users/example/Code/project-1/documentation/docs",
			"readOnly": true
		}
	],
	"repositories": [
		{ "path": "/Users/example/Code/project-1/documentation", "projectId": "project-1" },
		{ "path": "/Users/example/Code/project-1/frontend", "projectId": "project-1" }
	]
}
```

| Field           | Contract                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------- |
| `schemaVersion` | Integer `1`, independent of the software version.                                                 |
| `discovery`     | Optional global preference: `"explicit"` (default) or `"assisted"` (opt-in CLI discovery).        |
| `projects`      | Up to 1,024 records. IDs and canonical policy paths must each be unique.                          |
| `id`            | 1–64 lowercase ASCII letters, digits or internal hyphens.                                         |
| `policyPath`    | Canonical absolute path to a [project policy](lore-config.md) outside its served tree.            |
| `docsRoot`      | Canonical absolute directory resolved from the policy at registration, required to match on use.  |
| `readOnly`      | Boolean access preference. New entries default to `true`. Diagnostic probes always run read-only. |
| `repositories`  | Up to 4,096 mappings, one per canonical directory path.                                           |
| `path`          | Canonical absolute repository directory, supplied explicitly at link time.                        |
| `projectId`     | Exact ID of an existing project.                                                                  |

Stored paths must be normalized, well-formed strings without control, formatting or line separator
characters. Registry storage cannot overlap a registered root, policy or mapped directory. Lore
sorts projects by ID and mappings by path when publishing. The size cap applies independently of the
record limits. Project policies have a separate 1 MiB preflight limit.

## Discovery preference

`lore discovery` prints the active preference and `lore discovery set explicit|assisted` updates it
atomically in `projects.json`.

Both settings still require an [explicit repository link](../guides/manage-projects.md) for document
commands and MCP sessions—an unlinked checkout never receives access, metadata or tools
automatically. When set to `"assisted"`, `lore discover --workspace PATH` inspects the explicit
checkout boundary (stopping at the nearest `.git` marker without following symlinks or reading
inside `docs/`) to preview a `lore.config.json` policy or `docs/` directory. Passing `--prompt` in
an interactive TTY asks for explicit `[y/N]` confirmation before registering read-only or linking;
declining leaves `projects.json` unchanged and the checkout inactive.
`lore tui onboard --workspace PATH` reuses the same opt-in read-only discovery check to prefill the
interactive `Huh` wizard before explicit confirmation.

Existing registries without `discovery` use explicit selection. Initialization and later updates
preserve the omission until `lore discovery set` is run. Older Lore versions reject the field even
when set to `"explicit"`. Before downgrading, stop registry writers, make a private backup and
remove only the top-level `discovery` field, preserving ownership and permissions.

## Optional local learning progress

Learning progress is opt-in and stored separately from `projects.json` under
`$XDG_CONFIG_HOME/lore/progress/<projectId>.json` (or `~/.config/lore/progress/<projectId>.json`)
per [ADR 0017](../decisions/0017-optional-learning-progress.md). Neither `lore init` nor read-only
commands create `progress/` or any per-project file. When a developer explicitly runs
`lore skill progress record`, Lore enforces `0700` user-owned directory permissions, `0600` regular
file permissions, `O_NOFOLLOW` descriptor reads, per-project locking (`.progress-<projectId>.lock`),
atomic staging + rename publication, strict schema version `1` validation (`<= 64 KiB`, at most `64`
topics, printable single-line strings) and zero cross-project sharing. Removing the last topic or
running `lore skill progress clear --apply` deletes `<projectId>.json` and removes `progress/` when
empty. The same explicit `--apply` cleanup can remove an owned unreadable, oversized or newer-schema
progress file for recovery; see
[recover saved learning progress](../guides/registry-recovery.md#recover-saved-learning-progress).

## Workspace access

Each command reads fresh state. [Workspace selection](../guides/workspace-selection.md) uses these
same version 1 mappings. The `readOnly` setting limits workspace launches; `false` still requires an
explicit `--read-write` at startup. A missing checkout does not invalidate unrelated records. Older
versions without registry support can still use explicit `--config` diagnostics. There is no
automatic migration or downgrade. See [recovery](../guides/registry-recovery.md) for a version
mismatch or interrupted write.
