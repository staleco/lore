# Working on the Lore CLI

The [roadmap](../../docs/developer/plans/roadmap.md) identifies target commands. Inspect the
implemented entrypoint and tests before advertising support. Keep command parsing and rendering
separate from document operations, project resolution and client-specific adapters.

## Command contract

- Specify accepted arguments, missing values, conflicting options and unknown flags. Validate before
  performing I/O. State the path base for every path argument.
- Select the minimum authority needed. Version reporting should work without a project. A named
  diagnostic target must not switch the authority of an active session.
- Send requested output to stdout and actionable diagnostics to stderr. Define and test stable exit
  statuses for success, invalid input and operational failure. Keep protocol framing separate.
- When structured output is supported, document and test its schema. Do not mix progress messages,
  color codes, prompts or human explanations into machine-readable output.
- Define noninteractive behavior. Never infer approval from a missing terminal or silently rewrite a
  client registration. Preserve unrelated settings and provide a recovery path.

## Diagnostics and adapters

Report the distinction between a local installation, a configured registration, a successful
read-only probe and a client-confirmed active connection. Use **unknown** for unavailable evidence.
Report observed versions and modes with their source. A new probe is not an existing session.

Bound probes with timeouts, clean up child processes and distinguish missing configuration from
failure to start. Report sanitized differences, not configuration dumps. Use synthetic home
directories and client data to exercise repeated installation, interrupted updates, restoration,
unsupported clients and missing evidence.
