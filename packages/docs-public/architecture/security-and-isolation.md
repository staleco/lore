# Security and isolation

**Status:** the engine, [MCP server](mcp-server.md) and [diagnostic probes](diagnostics.md) enforce
explicit bindings. Lore operates under the local user's account. The client is granted document
operations, not unrestricted access to that account's files. Treat request arguments, Markdown and
frontmatter as untrusted data. Metadata such as `permissions` cannot confer access.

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

Read-only sessions advertise five tools. [Dispatch](../../../src/mcp/tools.ts) denies both mutations
before validation or document I/O. The engine independently enforces the same restriction. The
server never invokes Git, runs shell commands, stages edits or resets working trees.

The server binds the project before reading stdin. Startup failures produce a fixed diagnostic on
stderr and no project frames. Protocol and tool failures omit raw inputs, absolute paths, document
bodies and exception chains. Request IDs are echoed: use opaque IDs without sensitive data.

The CLI starts only its own server, in read-only mode, with a separate process deadline and output
budget. It treats client commands and snapshots as data. A name match describes only a connection in
the supplied snapshot. It cannot establish the active project, mode or version. Reports omit paths,
registration names, document metadata, client error text and child stderr.

The [registry](registry.md) is developer-owned. `project show` deliberately displays the selected
record's local paths for management and recovery. Named status reports only a validated project ID,
binding outcome and verified preference alongside diagnostic evidence. It rejects redirected paths
before launching a probe. Linking and unlinking update registry storage only.

For [workspace selection](configuration.md#resolution-contract), the developer or trusted launcher
supplies the absolute directory. A denied selection withholds inferred project IDs and registered
modes. A failed server launch returns no frames. Changing a link cannot redirect a running server or
revoke an existing session; stop the process to end its access.

## Filesystem guarantees and limits

The [filesystem layer](../../../src/filesystem/confinement.ts) verifies the bound root's device and
inode, checks each directory and rejects symlinks inside the tree, including dangling links and
aliases to otherwise allowed files. Discovery skips them. Multiply linked files are also ineligible.
Exclusions compare normalized, case-folded names. Reads use a bounded buffer, check the opened file
against the original snapshot and reject invalid UTF-8.

[Writes](../../../src/filesystem/writeFile.ts) stage complete content in the destination directory.
New files use private permissions and exclusive hard-link publication. A competing creator wins
without losing its data. Replacement checks file identity, size and timestamps, preserves ordinary
permission bits and publishes by rename. Conflicts detected before publication require a fresh read.
Replacement changes the inode; ownership, extended attributes and ACLs are not copied.

These controls assume a trusted local checkout and filesystem support for links and same-directory
rename. They are not a sandbox against a hostile concurrent process. Node's path-based operations
cannot prevent every ancestor swap or a write between the final snapshot check and rename. There is
no cross-process lock for document writes or power-loss durability guarantee. An I/O failure can
leave newly made parent directories, and a hard interruption can leave a hidden staging file.
Inspect the working tree before retrying after an interruption; never reset unrelated edits.
Registry writers use a [separate lock](registry.md#storage-and-conflicts).

## Failure evidence

Isolation tests must check that denied operations reveal no protected data and leave the relevant
trees untouched. Include two concurrent sessions with different policies and the same relative
filenames. See the [testing strategy](../../../docs/engineering/testing.md) and
[private reporting instructions](../../../SECURITY.md).
