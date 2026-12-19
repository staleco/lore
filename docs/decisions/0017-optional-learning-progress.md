---
number: '0017'
title: Opt-in local learning progress storage
date: '2026-12-19'
status: proposed
---

# Opt-in local learning progress storage

## Context

[ADR 0016](0016-developer-enablement-skills.md) shipped portable read-only developer enablement
skills (`onboard`, `learn` and `review`) across the CLI, MCP Prompts and Charm TUI, while explicitly
deferring optional local learning progress persistence until a developer-owned storage and deletion
contract exists under [ADR 0004](0004-ownership.md) and [ADR 0005](0005-isolation.md).

Developers working through multi-session learning paths in
[developer enablement](../plans/developer-enablement.md) may want to resume topics across sessions
without writing personal state into a shared repository, mutating `projects.json`, leaking topics
across projects or recording anything unless they explicitly opt in.

## Proposal

Store optional learning progress as developer-owned, per-project JSON files under Lore's existing
private configuration directory (`$XDG_CONFIG_HOME/lore/progress/<projectId>.json` or
`~/.config/lore/progress/<projectId>.json`) and manage it exclusively through explicit CLI
subcommands (`lore skill progress show|record|remove|clear`):

- **Zero-trace default and strict opt-in:** Never create `progress/` or any `<projectId>.json` file
  during `lore init`, `lore skill list`, `lore skill show`, `lore skill progress show` or any MCP
  request. Files are created only when the developer explicitly runs `lore skill progress record`.
- **Developer ownership and repository isolation:** Keep progress outside every repository and
  `docsRoot`, and separate from `projects.json` so registry schema version `1` stays unchanged and
  backwards-compatible.
- **Per-project confinement and filesystem safety:** Isolate each project to its own validated
  `<projectId>.json` file inside a `0o700` user-owned `progress/` directory using `0o600` file
  permissions, `O_NOFOLLOW` descriptor reads, `nlink === 1` checks, per-project exclusive locking
  (`.progress-<projectId>.lock`) and atomic staging + rename publication. Reject symlinks, unsafe
  modes, foreign ownership, oversized payloads (`> 64 KiB`) and unexpected fields.
- **Bounded, sanitized schema:** Store only `schemaVersion: 1`, `projectId` and at most `64` topic
  entries (`topic` 1–80 chars, `status` in `in-progress | completed | skipped`, ISO `updatedAt`,
  optional single-line `notes` up to 280 chars). Strip/reject control and bidi characters; never
  store repository paths, document excerpts or conversation transcripts.
- **Explicit review and zero-trace deletion:**
  - `lore skill progress show` inspects saved topics for a verified bound project without writing.
  - `lore skill progress record TOPIC` creates or updates one topic for a verified bound project.
  - `lore skill progress remove TOPIC` deletes one topic and removes `<projectId>.json` (and an
    empty `progress/` directory) when no topics remain.
  - `lore skill progress clear` previews by default and deletes `<projectId>.json` (and an empty
    `progress/` directory) only with `--apply`. Using `--project ID --apply` also permits removing
    an orphaned progress file after `lore project remove` without disclosing other projects.
- **Read-only `learn` skill integration (CLI only):** When `lore skill show learn` binds a project
  and a valid progress file already exists for that project, append a compact
  `Saved learning progress (local, developer-owned)` section so the developer can resume where they
  left off. When no progress file exists, `lore skill show learn` output stays byte-for-byte
  unchanged. Keep the stdio MCP server stateless (`prompts/get` does not read or mutate `progress/`)
  so sandboxed MCP profiles and frozen MCP contracts stay unchanged.

## Alternatives considered

- **Embed progress inside `projects.json`:** Couples personal learning state with project and
  repository bindings, increases registry lock contention and risks breaking existing
  `projects.json` readers or `lore edit` workflows.
- **Write a hidden `.lore-progress.json` inside each checkout:** Violates
  [ADR 0004](0004-ownership.md) by placing developer-specific state inside a project repository and
  risks accidental commits.
- **Expose MCP tools to mutate learning progress:** Expands MCP write surfaces and requires changes
  to read-only sandbox profiles ([ADR 0005](0005-isolation.md)) when explicit CLI commands already
  provide clear developer consent and zero-trace deletion.

## Consequences

- Declining to record progress or clearing all saved topics leaves zero `progress/` files or
  directories on disk.
- Removing a repository link or project never silently deletes repository documents; any orphaned
  per-project progress file can be reviewed or deleted explicitly with
  `lore skill progress clear --project ID --apply`.
- `src/mcp/` and `tests/verification/opencode/checkoutProfile.ts` remain untouched.
- Acceptance requires demonstrating:
  1. Reading or running `lore skill show learn` with no opt-in creates no `progress/` directory or
     files.
  2. Recording, updating, reviewing and clearing progress enforces `0o700`/`0o600` confinement,
     fails closed on unbound/ambiguous targets and isolates concurrent projects (`atlas` vs
     `meridian`).
  3. Clearing or removing the final topic removes both `<projectId>.json` and an empty `progress/`
     directory cleanly without affecting `projects.json` or other projects.
