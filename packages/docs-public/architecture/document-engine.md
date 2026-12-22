# Document engine

**Status: internal (local pre-1.0).** The [engine factory](../../../src/core/documentEngine.ts)
exposes eight synchronous operations on one
[bound session](../../../src/projects/projectSession.ts). The [MCP server](mcp-server.md) calls this
internal interface. The engine has no dependency on the transport, global project selection or a
background index.

## Start with a trusted binding

For a working example with automatic cleanup, see the
[engine tests](../../../src/core/documentEngine.test.ts). Given an absolute path to a
developer-selected [policy](configuration.md), the equivalent read-only code from the repository
root is:

```ts
import { createDocumentEngine } from './src/core/documentEngine.ts';
import { createProjectSession } from './src/projects/projectSession.ts';

function inspect(policyPath: string) {
	const session = createProjectSession({ policyPath });
	const engine = createDocumentEngine(session);
	return {
		summary: engine.describe(),
		firstPage: engine.list({ status: 'accepted', limit: 5 }),
		matches: engine.search({ query: 'cache' }),
	};
}
```

Supply `readOnly: false` at binding time only for an authorized writable project. Callers cannot
change the project or access mode through an operation. A new session is required to apply policy
changes. Document changes are visible on the next call.

## Operations

| Method            | Behavior                                                                                                                                                                                                                                                       |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `describe()`      | Walk visible filenames once. Return access mode, limits, exclusions, conventions, category counts and decision preview. The MCP adapter adds server identity.                                                                                                  |
| `audit()`         | Walk visible documents strictly inside `docsRoot` read-only. Report unreadable/oversized files, unclosed frontmatter, broken internal Markdown links and `#anchor` targets, out-of-root relative link warnings, duplicate ADR numbers and ADR metadata checks. |
| `list(filters?)`  | Filter by `category` and `status` case-insensitively. Return `totalMatched`, `returned` and a bounded `docs` array.                                                                                                                                            |
| `search(options)` | Match a trimmed literal `query` against paths and lines, including metadata. Return `totalMatchedFiles` and bounded `results`. Path-only matches can have empty `matches`.                                                                                     |
| `read(options)`   | Require one relative `path` or `adrNumber`. Read the document's frontmatter and return the requested one-based inclusive range, normalized to LF. Clamp `endLine` to the file length.                                                                          |
| `nextAdrNumber()` | Return the highest number, padded successor, range directory (or `null` when flat) and suggested filename prefix. This neither creates a file nor reserves an ID.                                                                                              |
| `edit(options)`   | Replace an exact nonempty `target` in `path` with literal `replacement` text, including the empty string. Require `replaceAll: true` for multiple matches. Return the replacement count.                                                                       |
| `write(options)`  | Create `path` and missing parent directories for UTF-8 `content`. Require `overwrite: true` to replace an existing file. Return `path`, `created` and `bytesWritten`.                                                                                          |

Invalid selectors, denied operations, ambiguous matches and unsafe paths throw before returning a
result. Adapters must validate untrusted arguments and map errors into safe interface-specific
messages. Never print raw exceptions, their causes or the session.

## Discovery and metadata

The engine walks directories in name order. Top-level files belong to `root`, which sorts last in
category summaries. Listing and search read one eligible document at a time. Exact totals require
scanning beyond the requested page; only the bounded results and snippets are retained. There is no
transactional snapshot of the whole directory tree.

The [frontmatter parser](../../../src/core/frontmatter/parseFrontmatter.ts) recognizes a leading
`---` block with string fields `number`, `title`, `description`, `author`, `date`, `status` and
`classification`, a `permissions` list and a single-level `navigation` map. Missing or incomplete
blocks yield empty metadata. It does not implement full YAML or interpret metadata as permissions.

Decision lookup uses the numeric filename prefix under the configured directory, not a frontmatter
claim. Short numeric requests are accepted. Missing and duplicate numbers fail. Numbering starts at
one and uses the largest visible prefix, leaving gaps intact. When `bucketSize` is a positive
integer, range labels use at least three digits independently of the filename width; when
`bucketSize` is `null`, `bucketDirectory` is `null` and `suggestedPathPrefix` targets the decision
directory directly (`<directory>/<nextNumber>-`). An exhausted sequence rejects a next-number
request, including the preview in `describe()`, rather than suggesting an unusable identifier.

Review [filesystem guarantees and limits](security-and-isolation.md) before enabling writes.
