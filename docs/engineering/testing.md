# Testing strategy

## Available now

`pnpm test` runs Vitest in Node. `pnpm test:boundaries` selects the
[repository checks](../../tests/boundaries/repository.test.ts). They verify private package
settings, pinned development tooling, import boundaries, symlinks and common indicators of
adopter-specific fixtures. Pattern checks cannot establish the provenance of a document. Review new
content before committing it.

The engine suites use [disposable projects](../../tests/helpers/syntheticProject.ts) with different
decision policies, access modes and byte limits. Run focused suites from the repository root:

```sh
pnpm exec vitest run src/policy/ src/projects/
pnpm exec vitest run src/filesystem/
pnpm exec vitest run src/core/
pnpm exec vitest run tests/isolation/projectIsolation.test.ts
```

The [isolation suite](../../tests/isolation/projectIsolation.test.ts) interleaves two live engine
instances in one process. The [publication tests](../../src/filesystem/writeFile.test.ts) inject a
competing creation and an interrupted rename at the filesystem boundary. Process-level MCP
compatibility checks belong to the server milestone.

Run `pnpm check` for the complete local gate. CI installs with the frozen lockfile on Linux and
macOS. Neither environment should require a client, a machine registry or a sibling repository.

## Add coverage alongside each capability

| Layer           | Location                          | Evidence                                                                                                            |
| --------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Unit            | Colocated `*.test.ts`             | Policy validation, metadata parsing, decision arithmetic, exact edits and error cases                               |
| Filesystem      | Temporary trees owned by the test | Valid reads and writes, exclusions, size limits, traversal, broken links and denied operations without side effects |
| Integration     | `tests/integration/`              | Real Node entrypoints, stdio framing, exit behavior, timeouts and redacted diagnostics                              |
| Compatibility   | `tests/compatibility/`            | Tool schemas and results, protocol negotiation, mode enforcement and identity consistency                           |
| Isolation       | `tests/isolation/`                | Conflicting bindings, separate worktrees, aliases and simultaneous sessions                                         |
| Client adapters | Synthetic client configurations   | Idempotent installation, preservation of unrelated settings and exact restoration                                   |

Add focused suite commands when their first tests land. Keep the default command comprehensive.
Exercise the real Node process for startup and transport behavior; a test runner's TypeScript
transform can mask runtime incompatibilities.

## Fixture discipline

Create small fictional projects in disposable directories. Use distinct policies and sentinel text
with deliberately overlapping relative paths and decision numbers. Run from an unrelated working
directory and isolate configuration, environment and home paths. Clean up temporary trees and child
processes even on failure.

Check both the returned result and the resulting filesystem state. For denied writes, verify that no
file or parent directory was created or modified. For failed selection, inspect initialization and
diagnostics for accidental disclosure. Compare the same synthetic cases on the previous server only
in an optional local exercise; never use private request transcripts as snapshots.
