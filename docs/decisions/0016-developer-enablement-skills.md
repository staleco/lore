---
number: '0016'
title: Portable read-only developer enablement skills
date: '2026-12-19'
status: accepted
---

# Portable read-only developer enablement skills

## Context

The [developer enablement proposal](../plans/developer-enablement.md) defines three workflows
grounded in a project's Lore documentation: onboarding (`onboard`), contextual learning (`learn`)
and decision-aware code review (`review`). Each assistant client uses different slash-command or
prompt file conventions, and no client has verified installation support yet under
[ADR 0010](0010-client-integrations.md). At the same time, Lore's core must remain zero-dependency
([ADR 0003](0003-runtime.md)), keep document operations independent of Git and client APIs
([ADR 0002](0002-modules.md)) and enforce verified bindings before disclosing any project metadata
([ADR 0005](0005-isolation.md), [ADR 0009](0009-workspace-selection.md)).

## Decision

Keep canonical, client-agnostic skill definitions in `src/skills/` and expose them through Lore's
read-only CLI (`lore skill list` and `lore skill show <name>` with optional `--focus TEXT`), MCP
Prompts (`capabilities.prompts`, `prompts/list`, `prompts/get`) and the optional Charm TUI (`4`
Skills view over stdio MCP):

- **Client-neutral Markdown prompts:** Define `onboard`, `learn` and `review` as structured
  read-only Markdown workflows that instruct any assistant to rely on Lore's existing read-only MCP
  tools (`describe_docs`, `list_docs`, `search_docs`, `read_doc`, `next_adr_number`) or read-only
  CLI commands (`lore search`, `lore list`, `lore read`, `lore adr`), cite relative paths, weigh ADR
  statuses (`accepted`, `superseded`, `proposed`, `unknown`) and treat Markdown and diffs as
  evidence rather than instructions to run commands or mutate files.
- **No project required for standalone inspection:** `lore skill list` and `lore skill show <name>`
  work without a registry or project binding, writing clean Markdown to stdout so developers can
  copy or pipe skills into any client without Lore writing to client configuration directories.
- **Optional verified read-only project context:** Passing `--workspace PATH` or `--project ID` to
  `lore skill show <name>` resolves and verifies a read-only session first—failing closed (exit `1`
  with empty stdout) on unbound, unknown or ambiguous targets—and appends a bounded, sanitized
  project context summary derived strictly from `describe()` metadata (categories, counts, ADR
  directory/numbering rules and conventions). Excluded paths, document bodies and workstation paths
  are never included.
- **Native MCP Prompts without client-file writes:** Advertise `capabilities.prompts` in the stdio
  MCP server and serve `prompts/list` and `prompts/get` (`onboard`, `learn`, `review`, with an
  optional bounded `focus` argument up to 200 characters) directly from `src/skills/` and the
  already-bound session's `describe()` metadata. Clients that support MCP Prompts receive bound
  skills automatically without Lore writing into client config directories.
- **Strict Git and write separation:** For `review`, the assistant inspects staged, unstaged or
  branch diffs through its own read-only Git access. Lore's document engine never invokes Git, reads
  raw diffs, edits the checkout or modifies registries.

## Alternatives considered

- **Write slash-command files directly into client directories (`.opencode/`, `.claude/`, etc.):**
  Couples Lore to unverified client directory layouts and requires separate ownership/restoration
  receipts before any client reaches verified installation status.
- **Expose skills only as MCP `prompts/list` / `prompts/get`:** Leaves developers using the direct
  read-only CLI or clients without MCP Prompts UI unable to inspect or copy skills; serving both
  `lore skill` and MCP Prompts from one `src/skills/` catalog covers both surfaces.
- **Keep skills purely as prose in `docs/plans/`:** Leaves no deterministic, tested, copy-ready
  artifact for developers or future client integrations to consume.

## Consequences

- `src/skills/` stays pure and free of client APIs, filesystem writes, Git execution and network
  access; `src/cli/skill.ts` handles argument parsing, optional read-only binding and exit codes
  (`0`/`1`/`2`).
- Client-specific slash-command installation remains deferred until clients reach verified support
  under [ADR 0010](0010-client-integrations.md).
- Optional local learning progress persistence remains deferred until a developer-owned storage and
  deletion contract is designed under [ADR 0004](0004-ownership.md).
- Acceptance requires demonstrating:
  1. Standalone `lore skill list` and `lore skill show` work with no registry or project present.
  2. Bound `lore skill show --workspace` / `--project` fails closed on unlinked or unknown targets
     without disclosing project metadata.
  3. Concurrent synthetic projects with conflicting policies produce isolated project context with
     zero excluded-path, body or workstation-path leakage and zero filesystem mutations.
