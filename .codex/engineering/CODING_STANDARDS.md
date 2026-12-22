# Writing and reviewing Lore code

Start with [engineering standards](../../docs/engineering/standards.md), the
[module map](../../packages/docs-public/architecture/overview.md) and the applicable decisions. Use
this checklist for implementation, refactors and code review. Apply the
[agent workflow](../../AGENTS.md) for approval and command permissions.

## Before editing

Trace the caller, the owning module and the affected contract. Search for existing types, schemas,
errors, constants, helpers and fixtures. Check installed versions before using an API. Name any
required dependency and justify it before introducing it. The initial runtime uses Node built-ins.

## Keep code reviewable

| Measure             | Rule                                                         |
| ------------------- | ------------------------------------------------------------ |
| Source or test file | Aim for 300 lines or fewer; hard stop at 400                 |
| Function            | Aim for fewer than 25 lines; keep within about 40            |
| Parameters          | At most four; group related inputs in a typed options object |
| Nesting             | At most three levels; use guard clauses                      |
| Responsibility      | One coherent responsibility per file                         |

Do not grow an oversized file. Put new behavior in the appropriate module and flag existing debt.
Split by responsibility, not arbitrary line count. Prefer a named domain module to a catch-all
utility collection. Extract repeated logic, but do not couple unrelated concepts merely because
their current implementations look similar.

## Make the data flow visible

- Use strict, erasable TypeScript, explicit relative `.ts` imports, `node:` built-ins and type-only
  imports. Prefer discriminated unions and literal types over syntax that requires emitted code.
- Parse unknown values at the boundary. Validate shape, ranges and cross-field constraints. Avoid
  `any`, unchecked casts and non-null assertions that conceal an invalid state.
- Keep public functions easy to find. Use intent-revealing names and short documentation comments
  describing purpose, inputs, results and non-obvious effects. Explain why a constraint exists.
- Separate policy data from logic. Name meaningful limits, timeouts and protocol values. Read
  environment variables at the configuration boundary and pass validated values inward.
- Keep the engine free of process I/O, client types and protocol framing. Pass required dependencies
  explicitly. Prefer pure transformations and isolate filesystem, time and process effects.
- Do not retain project state in mutable globals. Bound memory and work per request. Avoid repeated
  full scans, unbounded queues and caches that can outlive a session. Measure before optimizing.

## Handle failures deliberately

Distinguish invalid input, denied access, absence, conflicts and unexpected failures. Recover only
when the next action is safe. Never swallow errors or silently switch roots. Map failures to the
appropriate caller contract without returning secrets, internal stacks or document text. Clean up
owned resources on cancellation, startup failure and early returns.

## Mandatory refactoring pass

1. Replace repeated or meaningful literals with existing constants or validated configuration.
2. Check dependency direction, isolate side effects and remove interface-specific logic from core.
3. Consolidate duplicate definitions and repeated blocks. Remove unused imports, dead branches,
   commented-out code, debug output and bare TODOs.
4. Re-read the change as a reviewer. Look for accidental behavior changes, hidden defaults, unsafe
   error paths, missing denial cases and unrelated formatting.

## Definition of done

- Scope matches the approved plan. Existing work, ownership and accepted decisions are preserved.
- Applicable size, readability, configuration, error handling and dependency rules above are met.
  Complete the refactoring pass and identify any pre-existing violations relevant to this work.
- [Tests](TEST_GUIDELINES.md) protect the changed behavior. Review affected contracts,
  documentation, compatibility, data safety and recovery. No sensitive material appears in examples
  or output.
- Run the permitted checks for the task and review the final diff, including new files. If Git is
  unavailable, inspect the affected files directly and disclose the limitation.
- Report the changed files and purpose, exact checks and outcomes, assumptions, trade-offs, debt and
  outstanding risks. Identify skipped, deferred or unavailable evidence accurately.
