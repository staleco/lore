# Registry format

**Implemented, unreleased.** `lore init` creates `projects.json` in `$XDG_CONFIG_HOME/lore` or
`~/.config/lore` when `XDG_CONFIG_HOME` is unset or empty. Use an absolute location without `.`,
`..` or `.git` components. Lore does not create a preferences file. See the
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

All shown fields are required. The empty registry has empty arrays.

```json
{
	"schemaVersion": 1,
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

| Field           | Contract                                                                                                                |
| --------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `schemaVersion` | Integer `1`, independent of the software version.                                                                       |
| `projects`      | Up to 1,024 records. IDs and canonical policy paths must each be unique.                                                |
| `id`            | 1–64 lowercase ASCII letters, digits or internal hyphens.                                                               |
| `policyPath`    | Canonical absolute path to a [project policy](../architecture/configuration.md#example-policy) outside its served tree. |
| `docsRoot`      | Canonical absolute directory resolved from the policy at registration, required to match on use.                        |
| `readOnly`      | Boolean access preference. New entries default to `true`. Diagnostic probes always run read-only.                       |
| `repositories`  | Up to 4,096 mappings, one per canonical directory path.                                                                 |
| `path`          | Canonical absolute repository directory, supplied explicitly at link time.                                              |
| `projectId`     | Exact ID of an existing project.                                                                                        |

Stored paths must be normalized, well-formed strings without control, formatting or line separator
characters. Registry storage cannot overlap a registered root, policy or mapped directory. Lore
sorts projects by ID and mappings by path when publishing. The size cap applies independently of the
record limits. Project policies have a separate 1 MiB preflight limit.

Each command reads fresh state. [Workspace selection](../guides/workspace-selection.md) uses these
same version 1 mappings. The `readOnly` setting limits workspace launches; `false` still requires an
explicit `--read-write` at startup. A missing checkout does not invalidate unrelated records. Older
versions without registry support can still use explicit `--config` diagnostics. There is no
automatic migration or downgrade. See [recovery](../guides/registry-recovery.md) for a version
mismatch or interrupted write.
