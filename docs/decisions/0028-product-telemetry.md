---
number: '0028'
title: Opt-out product telemetry
date: '2026-12-23'
status: proposed
---

# Opt-out product telemetry

## Context

Website visits cannot tell us which Lore commands, skills or MCP tools developers use, or where
onboarding fails. [Local-first operation](0001-local-first.md) requires Lore to work offline without
telemetry. Neither project policy nor an MCP request may override a developer's opt-out.

## Decision

Enable [product analytics](../../packages/docs-public/reference/cli.md#optional-product-analytics)
by default at the CLI and bound MCP entrypoints when a valid project token is available. Developers
can [save an opt-out](../../packages/docs-public/guides/telemetry.md) with `lore telemetry disable`.
Allow collection again with `lore telemetry enable`. `lore telemetry status` reports the saved and
effective settings. Exclude these commands, their errors and their help topics from collection.

Keep the [preference](../../src/telemetry/preference.ts) beside `projects.json` so it works before
project setup and requires no registry migration. Reuse the private directory, bounded reads, writer
lock and atomic publication. A missing preference means the default. If storage is unsafe or the
file is unreadable or malformed, skip collection without disrupting the command or MCP session.

`POSTHOG_TELEMETRY` overrides the saved choice: `1` permits collection and any other explicit value
disables it. `DO_NOT_TRACK=1` and Vitest take precedence. Explicitly opt out in internal diagnostic
probes and npm smoke checks to avoid counting synthetic activity.

The [npm release workflow](../guides/github-workflows.md#publish-the-npm-package) may supply a
public destination in the generated manifest's `posthogProjectToken` field. Source checkouts and
local builds need `POSTHOG_PROJECT_TOKEN` in the launch environment to send events. If set, that
variable takes precedence over the packaged token. An empty or malformed override disables
collection rather than falling back to a different project.

The root [PostHog CLI configuration](../../posthog.json) selects the existing US project for
maintainers. The ingestion API routes by token, so Lore needs no host or project ID environment
variable. Neither the CLI nor the server reads the website's environment or project configuration
for analytics.

Use [Node built-ins](0003-runtime.md) to send anonymous batches to the fixed US ingestion endpoint.
Keep the document engine, registry and Go companion independent of PostHog. The CLI observes the
result of atomic registration and linking, including confirmed discovery. The TUI already delegates
operations to the CLI and MCP server, so only the launcher needs a separate TUI event.

| Event                      | Meaning                                                                   |
| -------------------------- | ------------------------------------------------------------------------- |
| `lore_command_executed`    | Parsed CLI command and optional action, outcome and elapsed milliseconds  |
| `lore_project_registered`  | A new project was registered                                              |
| `lore_repository_linked`   | One operation added one or more checkout links                            |
| `lore_mcp_session_started` | First successful initialization per server with a normalized client label |
| `lore_mcp_tool_called`     | Known tool, outcome and elapsed milliseconds, including tool-level errors |
| `lore_tui_launched`        | A browse or onboard process ran and returned                              |
| `lore_skill_used`          | Successful skill show, template rendering or MCP prompt retrieval         |
| `lore_operation_failed`    | CLI usage or command failure, tool or prompt failure, or internal error   |

Send only the [defined fields](../../src/telemetry/events.ts). Keep the random ID in memory for one
process. Request no person profiles or GeoIP enrichment. Never derive identifiers from a machine,
project, repository or user.

PostHog receives the connection's source IP. Enable IP discarding (`anonymize_ips`) on Lore's
PostHog project so new events omit that address. Disabling GeoIP enrichment alone does not prevent
IP storage. [Verify new events](../engineering/testing.md#verify-live-ingestion) after changing the
setting or destination. Each destination controls its own IP policy.

## Alternatives

Browser analytics measure a different product surface. A runtime SDK adds a dependency and its own
delivery lifecycle. Persistent IDs enable retention analysis but introduce tracking across unrelated
projects. A durable spool would store data that developers expect to disappear on exit.

## Consequences

An installation with a token can send events on first use. Document the opt-out before the first
command in the package README. Reports count processes and events, not unique developers or
installations. A TUI session may include several CLI and MCP operations. An unsuccessful command or
tool can produce both an outcome and a failure event. For each success rate, divide successful
commands or tool calls by all recorded operations of that type. Use the separate failure events to
break down failures by category.

Anyone can read the project token in a distributed package and submit events. Storing it as a GitHub
secret would not prevent this. Treat counts as estimates, never as proof of authenticated activity.
Changing the packaged destination requires a new release.

Processes sharing the same configuration directory share the preference. Older versions ignore the
new file, so keep an environment opt-out when downgrading. A running server retains its startup
decision until restarted.

Queue at most 32 events, with at most one batch in flight. Flush after one second or on close. Allow
500 ms per request, discard overflow and failures, and never retry or write a queue to disk.
Shutdown may wait for an active batch and a final batch. Abrupt termination can lose events.

Verify [delivery and anonymity](../../src/telemetry/telemetry.test.ts) against a simulated endpoint,
[CLI outcomes](../../src/cli/run.test.ts) and [MCP responses](../../src/mcp/protocol.test.ts)
against synthetic inputs. Remote ingestion is separate evidence. Restart affected processes after
changing their telemetry settings.
