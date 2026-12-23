---
number: '0028'
title: Opt-in product telemetry
date: '2026-12-23'
status: proposed
---

# Opt-in product telemetry

## Context

Website visits cannot tell us which Lore commands, skills or MCP tools developers use, or where
onboarding fails. [Local-first operation](0001-local-first.md) requires Lore to work offline without
telemetry. A project author or MCP request must never be able to opt a developer in.

## Decision

Offer
[optional product analytics](../../packages/docs-public/reference/cli.md#optional-product-analytics)
at the CLI and bound MCP entrypoints. Only `POSTHOG_TELEMETRY=1` in the launching process enables
collection. `DO_NOT_TRACK=1` overrides that choice.

The [npm release workflow](../guides/github-workflows.md#publish-the-npm-package) may supply a
public destination in the generated manifest's `posthogProjectToken` field. This lets installed
users opt in without obtaining a token. Source checkouts and local builds require an explicit
`POSTHOG_PROJECT_TOKEN`. If set, that variable takes precedence over the packaged token. An empty or
malformed override disables collection rather than falling back to a different project.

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
project, repository or user. The network service still sees the connection's source IP.

## Alternatives

Browser analytics measure a different product surface. A runtime SDK adds a dependency and its own
delivery lifecycle. Persistent IDs enable retention analysis but introduce tracking across unrelated
projects. A durable spool would store data that developers expect to disappear on exit.

## Consequences

Reports cover consenting processes, not unique developers or installations. A TUI session may
include several CLI and MCP operations. Count each event for its own purpose. An unsuccessful
command or tool can produce both an outcome and a failure event.

Anyone can read the project token in a distributed package and submit events. Storing it as a GitHub
secret would not prevent this. Treat counts as estimates, never as proof of authenticated activity.
Changing the packaged destination requires a new release.

Queue at most 32 events, with at most one batch in flight. Flush after one second or on close. Allow
500 ms per request, discard overflow and failures, and never retry or write a queue to disk.
Shutdown may wait for an active batch and a final batch. Abrupt termination can lose events.

Verify [delivery and anonymity](../../src/telemetry/telemetry.test.ts) against a simulated endpoint,
[CLI outcomes](../../src/cli/run.test.ts) and [MCP responses](../../src/mcp/protocol.test.ts)
against synthetic inputs. Remote ingestion is separate evidence. Disable the feature by removing the
opt-in and restarting the affected processes.
