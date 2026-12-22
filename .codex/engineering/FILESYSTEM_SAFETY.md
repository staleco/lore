# Reviewing filesystem changes

Apply the
[isolation requirements](../../packages/docs-public/architecture/security-and-isolation.md)
throughout discovery, direct access, decision lookup and mutation. Keep document I/O behind one
confinement boundary. Registry and client configuration have separate ownership and write rules.

## Resolve and confine

- Validate raw relative document path segments before normalization. Reject traversal, hidden
  entries, absolute paths, NULs and unsupported separators. Check extension and exclusion rules on
  both the requested and resolved paths.
- Compare canonical paths at directory boundaries. A textual prefix cannot distinguish two roots
  with similar names. Restrict reads to regular files. Skip symlinks during discovery.
- For creation, examine the nearest existing ancestor and any intervening links. A dangling link is
  not a missing file. Revalidate the path actually used for I/O. Account for replacement between
  validation and use; a prior existence check alone is insufficient.
- Bound actual bytes read and final UTF-8 bytes written. Enforce result and snippet caps during
  collection. Avoid loading the entire corpus to produce a bounded response.

## Protect the working tree

Check mode and input before creating parent directories or temporary files. For create-only writes
use an exclusive operation that fails if another writer wins. Do not use a replacing rename for a
create-only request. Keep explicit overwrite consent separate from exact-match edit consent.

For replacements and registry updates, plan atomic publication, appropriate file permissions,
conflict detection and cleanup after interruption. A same-directory rename can prevent a partial
read but does not by itself prevent losing a concurrent edit. Explain any platform constraints or
residual race before claiming safety. Never clean up a file the operation does not own.

## Verify with disposable trees

Cover equal-prefix siblings, excluded targets reached through aliases, dangling links, changed
parents, ambiguous edits, competing creation, oversize multibyte content and interrupted writes when
relevant. Compare contents and directory entries before and after denial. Never run mutation cases
against an adopter's checkout.
