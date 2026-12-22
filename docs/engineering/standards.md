# Engineering standards

## Code and contracts

- Follow the [module boundaries](../../packages/docs-public/architecture/overview.md). Introduce a
  module with a concrete responsibility. Keep platform differences in adapters and avoid circular
  imports.
- Use strict TypeScript, `node:` built-ins, relative `.ts` paths and `import type`. Avoid constructs
  requiring a transform. The [compiler configuration](../../tsconfig.json) checks the subset that
  can run with Node's native type stripping.
- Receive JSON, environment variables, filesystem data and client messages as untrusted inputs.
  Validate shape, ranges and cross-field constraints before constructing typed values. Prefer
  `unknown` and narrowing to assertions. Make validated policies and session state immutable.
- Keep domain failures distinguishable: invalid input, missing documents, denied operations and
  unexpected I/O errors need different handling. Translate errors at the interface boundary. Give
  the caller an actionable message without echoing sensitive input.
- Keep human output in the CLI. Reserve MCP stdout for newline-delimited protocol frames and send
  sanitized diagnostics to stderr. Define stable CLI exit behavior alongside each command.

## Tooling and dependencies

Use the pinned toolchain and [verification commands](../../CONTRIBUTING.md). Biome owns formatting
and linting (including type-aware rules); `tsc --noEmit` owns strict type checking. Keep
suppressions local and explain their necessity. Do not relax a repository-wide check to accommodate
one call site.

Use exact development dependency versions and update the lockfile with pnpm. Review direct and
transitive changes, lifecycle scripts, runtime support and CI impact. Do not add a local path
dependency. The initial runtime uses built-ins only; see [ADR 0003](../decisions/0003-runtime.md).

## Change review

Include the behavior change, tests and affected docs together. Identify any changes to the MCP
contract, project selection, authority or persisted data. Include migration and recovery
instructions when changing stored state. Keep private documents and local registrations out of
patches, review attachments and CI logs.

Use repository-relative links and owner-independent workflows. The GitHub owner is `staleco`. Verify
remotes, branch protections and CI permissions separately from package versioning.
