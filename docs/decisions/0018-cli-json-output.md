---
number: '0018'
title: Opt-in JSON output contract for read-only CLI commands
date: '2026-12-19'
status: accepted
---

# Opt-in JSON output contract for read-only CLI commands

## Context

Lore's direct CLI (`lore list`, `lore search`, `lore read`, `lore adr`, `lore project list/show`,
`lore discovery`, `lore skill`, `lore version`) currently emits only human-readable text to stdout.
Developers and local editor/automation scripts that want structured results from a bound workspace
without spawning a persistent stdio MCP session benefit from an opt-in `--json` flag, while default
human-readable output must remain byte-for-byte unchanged under [ADR 0006](0006-mcp.md) and
[ADR 0007](0007-releases.md).

## Decision

Add an opt-in `--json` boolean flag exclusively to Lore's read-only data commands, preserving strict
stdout/stderr separation, fail-closed exit codes (`0`/`1`/`2`) and zero ANSI coloring on stdout:

- **Supported read-only commands:**
  - `lore version --json` → `{ name, version }`
  - `lore list ... --json`, `lore search ... --json`, `lore read ... --json`,
    `lore adr list|read|next|template ... --json` → exact `DocumentEngine` / ADR template result
    objects (matching the corresponding read-only MCP tool payloads)
  - `lore policy template ... --json` → `{ suggestedFileName, policy }`;
    `lore policy check --config PATH [--root PATH] --json` →
    `{ valid, state, totalDocs, categories, adr, conventionsCount, allowedExtensions, excludedPathsCount }`
    (never includes workstation paths)
  - `lore discovery --json` → `{ discovery }`
  - `lore project list --json` → `{ projects: [{ id, readOnly, repositoryCount }] }` (never includes
    workstation paths)
  - `lore project show ID --json` → `{ id, policyPath, docsRoot, readOnly, repositories }`
  - `lore skill list --json` → `{ skills: [{ name, summary }] }`
  - `lore skill show NAME ... --json` → `{ name, summary, focus, prompt }`
  - `lore skill template NAME ... --json` → `{ name, format, suggestedFileName, content }`
  - `lore skill progress show ... --json` → `{ projectId, entries }` (empty array when absent; never
    creates files or directories)
- **Strict stdout/stderr and exit-code contract:**
  - Exit `0`: stdout contains exactly one formatted UTF-8 JSON object followed by `\n` with zero
    ANSI escape sequences (even on interactive TTYs); stderr is empty.
  - Exit `1` (operational/denial) or exit `2` (usage error): stdout is empty (`""`) and sanitized
    recovery guidance is written to stderr.
- **Read-only scope boundary:**
  - Mutating and interactive commands (`init`, `edit`, `discovery set`, `project add`,
    `project remove`, `link`, `unlink`, `discover`, `skill progress record|remove|clear`, `install`,
    `restore`, `tui`) reject `--json` with exit `2`. Diagnostic commands (`status`, `doctor`) were
    deferred in this initial slice and subsequently specified in
    [ADR 0019](0019-diagnostic-json-output.md).
  - Default human-readable output without `--json` remains unchanged.
  - `src/mcp/` and `projects.json` remain untouched.

## Alternatives considered

- **Emit JSON error objects on stdout for exit `1`/`2`:** Breaks Lore's universal fail-closed CLI
  contract (`stdout === ""` on every failure) tested in `contractFreeze.test.ts` and forces shell
  pipelines to parse stdout even when a command failed.
- **Include `status` and `doctor` in the initial `--json` slice:** Diagnostic reports can return
  partial output alongside exit `1` and carry a wider client/probe schema; deferring diagnostic JSON
  keeps the initial contract simple and unambiguous.
- **Keep CLI output text-only:** Forces scripts to parse human-formatted tables and snippets with
  fragile regular expressions or launch an MCP client just to run one read-only lookup.

## Consequences

- Scripts can consume structured document, ADR, registry, skill and progress data with `jq` or any
  JSON parser without touching MCP or mutating state.
- `formatCliStdout` in `src/cli/theme.ts` bypasses ANSI styling whenever `--json` is supplied.
- Adding `--json` to `status` or `doctor` later requires its own documented schema and partial-error
  contract.
- Acceptance requires demonstrating:
  1. Every supported read-only command returns valid JSON on exit `0` with zero ANSI codes on TTYs
     and zero host-path leakage in `project list --json`.
  2. Denials (unbound workspace, missing document, unknown project) exit `1` with empty stdout.
  3. Mutating, interactive and diagnostic commands reject `--json` with exit `2` and empty stdout.
