# `lore.config.json` reference

Use `lore.config.json` to choose which Markdown files Lore serves, limit search results, set ADR
numbering and share writing conventions with readers.

**Implemented (local pre-1.0).** The project owns this file. Keep it alongside the documentation
directory, outside the tree it serves. Repository mappings and `readOnly` belong in the
[developer registry](registry.md), not here. A policy cannot grant write access.

## Complete example

For [the two-project walkthrough](../guides/manage-projects.md), save this as
`~/Code/project-1/documentation/lore.config.json` and
`~/Code/project-2/documentation/lore.config.json` when creating new policies by hand. Each owner
needs its own `docs/` directory. This example uses the starter limits, excludes two paths and keeps
architecture decision records (ADRs) in one directory. Customize each policy independently.

```json
{
	"docsRoot": "./docs",
	"allowedExtensions": [".md"],
	"excludedPaths": ["private", "notes/scratch"],
	"limits": {
		"maxDocBytes": 131072,
		"defaultListLimit": 10,
		"maxListLimit": 100,
		"defaultSearchLimit": 5,
		"maxSearchLimit": 20,
		"defaultMatchesPerFile": 2,
		"maxMatchesPerFile": 5,
		"maxLineSnippetChars": 120
	},
	"adr": {
		"directory": "decisions",
		"digits": 4,
		"bucketSize": null
	},
	"categories": {
		"guides": "Setup and troubleshooting walkthroughs.",
		"root": "Project overview."
	},
	"conventions": ["Use relative Markdown links.", "Describe alternatives in each ADR."]
}
```

**All seven top-level keys are required.** [Run `lore policy template`](cli.md#policy-commands) to
print a starter file. Lore does not fill in missing keys from the template. Use plain JSON without
comments or trailing commas. Lore trims string values and rejects blank values and NUL characters.

## `docsRoot`

**String.** The existing directory containing the documents. Lore resolves relative paths from the
real location of the policy file, regardless of where you run the command. In the example, `./docs`
means `~/Code/project-1/documentation/docs/` for Project 1. Reading `hello.md` through Project 2
instead opens `~/Code/project-2/documentation/docs/hello.md`.

The loader also accepts an absolute directory, but a relative path keeps the policy portable.
`lore policy template --docs-root` accepts only a relative subdirectory. A registered root or an
explicit `--root` must resolve to the same directory. A mismatch stops the session; Lore never
switches to a different root.

## `allowedExtensions`

**Nonempty array of strings.** Use `[".md"]`. Lore matches the suffix case-insensitively, so
`README.MD` qualifies. Adding `.mdx`, `.markdown` or any other extension makes the policy invalid.
The [filesystem restrictions](../architecture/security-and-isolation.md#checks-by-operation) still
apply: hidden entries and symlinks are skipped during discovery.

## `excludedPaths`

**Array of strings.** Use `[]` for no additional exclusions. Entries block discovery, reads and
writes. Match whole names or paths relative to `docsRoot`, without the `docs/` prefix:

| Entry           | Excludes                                 | Still visible               |
| --------------- | ---------------------------------------- | --------------------------- |
| `private`       | `private/a.md` and `guides/Private/a.md` | `private-notes/a.md`        |
| `notes/scratch` | `notes/scratch/a.md`                     | `guides/notes/scratch/a.md` |
| `draft.md`      | `draft.md` and `guides/draft.md`         | `guides/draft-v2.md`        |

A single name matches at any depth. A multi-part path matches only that path and its descendants
from the root. Matching ignores case and treats entries literally, so `*.md` is not a wildcard. Use
`/` separators. Lore strips trailing slashes and rejects leading slashes, empty interior segments,
`.` or `..` segments and backslashes.

## `limits`

**Object.** All eight fields are required positive safe integers. Each `default…` value must be at
most its corresponding `max…` value. Defaults apply when a request omits a limit. Lore caps larger
requests at the configured maximum.

| Key                     | Starter value | What it controls                                                                                                                                                     |
| ----------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `maxDocBytes`           | `131072`      | Maximum UTF-8 bytes per document (128 KiB), including frontmatter. Applies to whole-file reads, even for a line range, and to the final content of writes and edits. |
| `defaultListLimit`      | `10`          | Documents returned by a list request without a limit, including `lore adr list`.                                                                                     |
| `maxListLimit`          | `100`         | Most documents a list request can return.                                                                                                                            |
| `defaultSearchLimit`    | `5`           | Matching files returned by default, including by `lore search`.                                                                                                      |
| `maxSearchLimit`        | `20`          | Most matching files a search can return.                                                                                                                             |
| `defaultMatchesPerFile` | `2`           | Matching lines shown per file by default.                                                                                                                            |
| `maxMatchesPerFile`     | `5`           | Most matching lines a caller can request per file.                                                                                                                   |
| `maxLineSnippetChars`   | `120`         | Length of a trimmed matching line to keep, in UTF-16 code units. Lore appends `...` after this many units if the line is longer.                                     |

For example, to see more files with less text per file, set `defaultSearchLimit` to `10` and
`defaultMatchesPerFile` to `1`. A search then returns up to ten files with at most one matching line
each. A filename match alone can return a file with no matching lines. Result limits reduce what
Lore returns, not how many files it scans to count matches.

`maxDocBytes` cannot exceed Node's `buffer.constants.MAX_STRING_LENGTH`. An oversized document can
appear in the file count but fail when Lore reads its contents. Use `lore docs check` to find it.

## `adr`

**Object.** Controls how Lore recognizes numbered decisions and suggests the next filename.
`directory`, `digits` and `bucketSize` are required, even if the project has no decisions yet.

- **`directory`** (string): top-level directory under `docsRoot` to scan, including subdirectories.
  The name cannot start with `.` or contain slashes, backslashes or colons.
- **`digits`** (integer from 1 to 15): exact width of the numeric filename prefix. With `4`,
  `0007-cache.md` counts but `7-cache.md` does not.
- **`bucketSize`** (`null` or an integer from 1 to 1,000,000,000,000,000): use `null` to suggest
  files directly in `directory`. A number groups suggestions into folders covering that many
  decision numbers.
- **`firstBucketStartsAtZero`** (boolean): required when `bucketSize` is a number. Omit it when
  `bucketSize` is `null`. It changes only the first folder label. Numbering starts at 1 either way.

### Flat and bucketed paths

With the flat example above, the first suggested prefix is `decisions/0001-`. To group decisions in
sets of 25, replace the `adr` object with:

```json
{
	"directory": "decisions",
	"digits": 4,
	"bucketSize": 25,
	"firstBucketStartsAtZero": true
}
```

| `firstBucketStartsAtZero` | First prefix              | Prefix after ADR 0025     |
| ------------------------- | ------------------------- | ------------------------- |
| `true`                    | `decisions/000-025/0001-` | `decisions/026-050/0026-` |
| `false`                   | `decisions/001-025/0001-` | `decisions/026-050/0026-` |

Folder labels use at least three digits, independently of `digits`. Lore advances from the highest
visible matching filename, leaving gaps alone. Changing the layout does not move existing files.
[`lore adr next`](../guides/browse-and-read-docs.md#bucketed-vs-flat-adr-paths) previews a prefix
without reserving a number or creating a file.

## `categories`

**Object mapping category names to description strings.** Use `{}` to omit descriptions. The first
directory in a document path determines its category: `guides/setup/mac.md` belongs to `guides`. Use
`root` for files directly under `docsRoot`, such as `README.md`.

Keys match discovered names exactly. In the example, `decisions/0001-cache.md` is still visible even
though `categories` has no `decisions` entry. The
[MCP `describe_docs` tool](mcp-compatibility.md#payload-fields) reports that category with a `null`
description. Adding a description does not create a directory or make an empty category appear.

## `conventions`

**Array of strings.** Use `[]` for no guidance. Each string is a writing instruction that
`describe_docs` shares with readers and assistants. For example,
`"Describe alternatives in each ADR."` asks authors to explain their choice. Lore does not reject a
document that omits that section.

## Validate and apply changes

From the directory containing `lore.config.json`, run:

```sh
lore policy check --config "$PWD/lore.config.json"
lore docs check --config "$PWD/lore.config.json" --errors-only
```

Both checks are read-only and work before registration. The first checks the policy file (up to 1
MiB), root and document inventory. Expect `Policy: verified` and exit `0`. The second checks
document contents, links and ADR consistency. See [CLI policy commands](cli.md#policy-commands).

If `policy check` exits `1`, it prints guidance to stderr and leaves stdout empty. Check these
common causes:

- **Invalid policy:** supply every required key, keep defaults within their maxima and remove
  `firstBucketStartsAtZero` entirely for a flat layout, even if its value is `false`.
- **Unavailable root:** check that `docsRoot` resolves to an existing, accessible directory.
- **Conflicting root:** check that `--root` and `docsRoot` point to the same directory. For a
  registered project, also check the [stored root](registry.md#schema-version-1).

Each CLI invocation loads the policy again. Restart a running MCP server to pick up changes; the
[session settings](../architecture/configuration.md#sources-of-authority) are fixed at startup.
