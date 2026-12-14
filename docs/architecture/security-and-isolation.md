# Security and isolation

**Implementation requirements.** Lore will operate under the local user's account. The client is
granted document operations, not unrestricted access to that account's files. Treat request
arguments, Markdown and frontmatter as untrusted data. Metadata such as `permissions` cannot confer
access.

## Checks by operation

| Operation          | Required behavior                                                                                                                                                                   |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Start a session    | Verify [the binding](configuration.md) before discovering documents or advertising project information.                                                                             |
| Discover or search | Skip hidden entries, symlinks, excluded paths and non-Markdown files. Enforce file, result and snippet limits.                                                                      |
| Read a document    | Require an allowed relative path or unique decision number. Validate the requested and resolved target, including exclusions. Read only regular Markdown files within the byte cap. |
| Create a document  | Check mode, path and nearest existing parent before creating directories. Reject dangling links and avoid overwriting a file created concurrently.                                  |
| Edit or overwrite  | Require write access, recheck confinement and enforce the final UTF-8 byte cap. Require a unique exact target unless replacing all, or explicit consent for full overwrite.         |
| Diagnose           | Report only the evidence needed for the diagnosis. Omit bodies, secrets, unrelated settings and raw protocol transcripts.                                                           |

Reject absolute document paths, traversal, hidden segments, NUL bytes and unsupported separators.
Check path components before normalization. Compare canonical paths by directory boundaries, not
string prefixes. An alias must never grant access to an excluded file or a different project.
Validate the target used for I/O, including when a formerly missing file appears during creation.

Read-only sessions advertise five tools. Reject calls to both mutations at dispatch and at the
mutation boundary, before any filesystem side effect. The server must not invoke Git, run shell
commands, stage edits or reset working trees.

## Failure evidence

Isolation tests must check that denied operations reveal no protected data and leave the relevant
trees untouched. Include two concurrent sessions with different policies and the same relative
filenames. See the [testing strategy](../engineering/testing.md) and
[private reporting instructions](../../SECURITY.md).
