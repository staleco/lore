# Configuration and ownership

**Implemented:** explicit local policy binding and a developer-owned project registry. Automatic
workspace selection remains planned.

## Sources of authority

| Owner     | Owns                                                                                                      | Location                                        |
| --------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Lore      | Engine, supported policy schema, CLI and client integrations                                              | This repository                                 |
| Project   | Authoritative Markdown, exclusions, limits, category descriptions, decision rules and writing conventions | Source checkout; policy outside the served tree |
| Developer | Trusted repositories, policy location, access mode, preferences and client registrations                  | Workstation, outside project checkouts          |

The [session factory](../../src/projects/projectSession.ts) requires an absolute `policyPath` to a
JSON file outside the served tree. It resolves the policy's `docsRoot` relative to the canonical
policy file, then verifies any independently supplied absolute `docsRoot` against the same real
directory. A trusted root alias is permitted. A missing root, non-directory or mismatch fails
binding. `readOnly` defaults to `true`; use a boolean, not a string. Settings are frozen for the
lifetime of the session.

The [stdio server](../guides/local-mcp-server.md) maps `--config` to `policyPath` and optional
`--root` to the independent root assertion. It enables writes only with `--read-write`. Neither
environment variables nor request parameters select a project. Restart to change policy or mode.

The [CLI](../reference/cli.md) uses these same path arguments for a read-only probe. It passes the
verified canonical root as an assertion even when the caller omitted `--root`. `--client-config`
selects an [OpenCode settings file](../reference/opencode.md) for inspection only. Its commands,
policies and access flags cannot supply or change the probe's binding.

## Example policy

This synthetic policy sits alongside the `docs/` directory. All fields shown are required. Limits
must be positive safe integers and defaults cannot exceed their maxima. Only the `.md` extension is
supported. `adr.directory` is a visible top-level name; `digits` is between 1 and 15.

```json
{
	"docsRoot": "./docs",
	"allowedExtensions": [".md"],
	"excludedPaths": ["private", "notes/scratch"],
	"limits": {
		"maxDocBytes": 65536,
		"defaultListLimit": 10,
		"maxListLimit": 25,
		"defaultSearchLimit": 5,
		"maxSearchLimit": 20,
		"defaultMatchesPerFile": 2,
		"maxMatchesPerFile": 5,
		"maxLineSnippetChars": 120
	},
	"adr": {
		"directory": "decisions",
		"digits": 4,
		"bucketSize": 25,
		"firstBucketStartsAtZero": true
	},
	"categories": { "decisions": "Atlas design decisions" },
	"conventions": ["Record the alternatives considered."]
}
```

Category descriptions annotate discovered directories; they do not restrict discovery. Empty
categories, conventions and exclusions are valid. Exclude a single directory name anywhere in the
tree or a root-relative subtree. List and search requests above the configured limits are clamped.

## Developer registry

The [registry](registry.md) stores project bindings and repository associations in
`~/.config/lore/projects.json` by default. See the
[format and location rules](../reference/registry.md). `lore status --project ID` checks a named
binding. Direct `--config` diagnostics and MCP startup remain independent of the registry.

## Example workspace mapping

Suppose Atlas has `atlas/docs/`, a policy at `atlas/lore.config.json` declaring `./docs`, and a
separate `atlas-dashboard/` repository. A developer can
[link both repositories](../guides/manage-projects.md) to Atlas. The associations are stored for
future workspace selection. Starting Lore from another directory does not change the meaning of
`./docs`.

## Resolution contract

The following includes planned workspace resolution. Today the developer selects a policy or a named
diagnostic target explicitly.

1. Accept a trusted client workspace signal or an explicit developer binding. A client's launch
   directory alone is insufficient when it does not identify the workspace.
2. Canonicalize repository paths and require one matching project. Resolve nested working
   directories to their owning checkout. Treat separate worktrees as distinct; a symlink alias is
   not a second grant.
3. Validate the selected policy. Locate a relative root from the policy file, even when the policy
   lives in another checkout. Support compatible existing policy filenames.
4. If a developer mapping also specifies a root, require canonical equality. Reject missing roots,
   conflicting signals and policy or registry files inside the served tree.
5. Create one immutable session containing the verified project, canonical root, validated policy
   and effective mode. New registrations default to read-only. A restriction cannot be relaxed by a
   document, a client request or a tool argument.

On failure expose no tools, counts, categories or conventions. Rebinding requires a new session.
Diagnostic selection is for inspecting a configuration; it cannot redirect a connected client.

See [ADR 0004](../decisions/0004-ownership.md) and [ADR 0005](../decisions/0005-isolation.md).
