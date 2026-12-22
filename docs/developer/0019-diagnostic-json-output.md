---
number: '0019'
title: Opt-in JSON output for diagnostic commands (status and doctor)
date: '2026-12-19'
status: accepted
---

# Opt-in JSON output for diagnostic commands (status and doctor)

## Context

[ADR 0018](0018-cli-json-output.md) added an opt-in `--json` flag to Lore's read-only data commands
and deliberately deferred `lore status` and `lore doctor` because diagnostic runs can return a
completed report with individual failed checks alongside exit `1`. Scripts, CI checks and local
editor helpers that verify bindings, MCP probes or client registrations benefit from structured JSON
diagnostics without parsing human-readable lines.

Lore's internal diagnostic model (`Report` and `Finding` in
[`src/diagnostics/types.ts`](../../src/diagnostics/types.ts)) already collects strictly sanitized
facts—installation compatibility, binding state, registry mode, read-only MCP probe metadata, client
inspection states and `PASS`/`WARN`/`FAIL` findings—without workstation paths, raw configuration
text, document bodies or credentials.

## Decision

Extend opt-in `--json` support to `lore status` and `lore doctor` with a dedicated diagnostic JSON
contract while keeping [ADR 0018](0018-cli-json-output.md)'s empty-stdout-on-exit-`1` rule unchanged
for all read-only data commands:

- **`lore status [options] --json`** emits one formatted UTF-8 JSON object followed by `\n` (zero
  ANSI styling):
  - `command`: `"status"`
  - `cli`: `{ name, version }`
  - `ok`: boolean (`true` when zero checks are `FAIL`, `false` otherwise)
  - `installation`: `{ runtime, compatible, entrypoint }`
  - `binding`: binding verification state string
  - `registry`: verified/failed registry evidence object, or `null` when not inspected
  - `client`: sanitized client inspection evidence object, or `null` when not inspected
  - `probe`: read-only MCP probe evidence object
  - `agreement`: `"matching" | "mismatched" | "unknown"`
- **`lore doctor [options] --json`** emits all fields above (`"command": "doctor"`) plus:
  - `checks`: array of `{ level: "PASS" | "WARN" | "FAIL", label, advice? }`
  - `totals`: `{ PASS, WARN, FAIL }`
- **Exit-code and stream semantics:**
  - **Exit `0`** (`ok: true`, zero `FAIL` checks): stdout is one valid UTF-8 JSON object + `\n`;
    stderr holds any `WARN` recovery advice lines (or empty when there are no warnings).
  - **Exit `1` (completed report with `FAIL` check):** stdout still emits the completed sanitized
    JSON report (`ok: false`) so callers can inspect which check failed without scraping text;
    stderr holds the recovery advice lines (matching human `status` and `doctor` output).
  - **Exit `1` (aborted or uncollected error):** stdout is empty (`""`) and stderr holds a sanitized
    error message.
  - **Exit `2` (usage error):** stdout is empty (`""`) and stderr holds usage guidance.
- **Boundary preservation:** Mutating and interactive commands (`init`, `edit`, `discovery set`,
  `project add`, `project remove`, `link`, `unlink`, `discover`,
  `skill progress record|remove|clear`, `install`, `restore`, `tui`) continue rejecting `--json`
  with exit `2`. Default non-JSON output for `status` and `doctor` remains unchanged.

## Alternatives considered

- **Keep stdout empty on exit `1` for `status --json` and `doctor --json`:** Forces callers to
  re-run without `--json` and parse text whenever a probe or client check fails, defeating the main
  purpose of machine-readable diagnostics.
- **Return exit `0` even when checks fail in `--json` mode:** Breaks shell exit-code checks
  (`if   lore doctor --json`) and diverges from human `status`/`doctor` exit semantics.

## Consequences

- `status` and `doctor` JSON payloads reuse `Report` and `Finding` directly without leaking
  workstation paths, raw inputs, secrets or document bodies.
- [ADR 0018](0018-cli-json-output.md) remains in force for read-only data commands and mutating
  command exclusions; this record supersedes only the temporary exclusion of `status` and `doctor`.
- Acceptance requires automated tests verifying exit `0` JSON reports, exit `1` completed-report
  JSON with `ok: false` and zero path leakage, exit `2` empty stdout on invalid flags, and unchanged
  non-JSON output.
