# Configuration and ownership

**Implemented:** explicit policy binding, named diagnostics and workspace selection using a
developer-owned project registry.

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

The [stdio server](../guides/local-mcp-server.md) accepts `--config` with an optional `--root`
assertion or `--workspace` with a linked directory. It enables writes only with `--read-write`.
Workspace writes also require a writable registration. Restart Lore to change policy or mode. The
[OpenCode adapter](client-integrations.md) always requests read-only access.

The [CLI](../reference/cli.md) uses these same path arguments for a read-only probe. It passes the
verified canonical root as an assertion even when the caller omitted `--root`. `--client-config`
selects an [OpenCode](../reference/opencode.md), [Claude Code](../reference/claude-code.md),
[Antigravity](../reference/antigravity.md), [Cursor](../reference/cursor.md) or
[VS Code](../reference/vscode.md) file for inspection only. Its commands, policies and access flags
cannot supply or change the probe's binding.

## Example policy

This synthetic policy sits alongside the `docs/` directory. All fields shown are required unless
using flat decision directories. Limits must be positive safe integers and defaults cannot exceed
their maxima. Only the `.md` extension is supported. `adr.directory` is a visible top-level name;
`digits` is between 1 and 15. For flat decision directories without numbered range folders, set
`"bucketSize": null` and omit `firstBucketStartsAtZero`.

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
binding. Direct `--config` diagnostics and `--config` MCP launches bypass the registry.

## Example workspace mapping

Suppose Atlas has `atlas/docs/`, a policy at `atlas/lore.config.json` declaring `./docs`, and a
separate `atlas-dashboard/` repository. A developer can
[link both repositories](../guides/manage-projects.md) to Atlas. Selecting `atlas-dashboard/src`
then serves the registered Atlas checkout's documents. Starting Lore from another directory does not
change the meaning of `./docs`.

## Resolution contract

1. Require a trusted absolute directory supplied as `--workspace`. The caller is responsible for
   identifying the intended workspace. Lore never substitutes the process directory, client
   settings, an environment hint or a protocol request. Reject mixed selectors.
2. The [resolver](../../src/projects/resolveProject.ts) reads one validated registry snapshot.
   [Workspace selection](../../src/projects/workspace.ts) canonicalizes the existing directory, then
   checks whole path components up to the outermost possible mapping. Each normalized and canonical
   path is limited to 128 components. No repository contents are enumerated.
3. Include the first directory with a `.git` directory or regular file and stop there. Never read
   the marker or invoke Git. Reject inaccessible, linked or special markers. An unlinked nested
   checkout or worktree cannot inherit an outer link. Without a marker, explicit directory links
   still apply.
4. Require one distinct project ID among the matching links. Multiple links to that ID agree;
   different IDs within a boundary conflict. An alias can identify an existing mapping. Check the
   supplied path and each expansion of an aliased parent for redirected links or conflicting
   ownership.
5. Verify only the selected project's canonical policy and root, then recheck the workspace and its
   boundaries before use. Bind the validated session once. An explicit write request against a
   read-only registration fails startup. Diagnostics always probe read-only.

On failure expose no tools, counts, categories or conventions. Rebinding requires a new session.
Diagnostic selection is for inspecting a configuration; it cannot redirect a connected client.

These checks identify local paths, not repository history. They assume a trusted launcher and local
filesystem; see the [filesystem limits](security-and-isolation.md#filesystem-guarantees-and-limits).
See [ADR 0004](../decisions/0004-ownership.md), [ADR 0005](../decisions/0005-isolation.md) and
[proposed ADR 0009](../decisions/0009-workspace-selection.md).
