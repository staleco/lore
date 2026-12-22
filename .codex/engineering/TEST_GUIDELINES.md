# Choosing tests for Lore

Follow [Lore's testing strategy](../../docs/developer/engineering/testing.md) for suite locations
and [AGENTS.md](../../AGENTS.md) for verification permissions. Test the smallest boundary that would
detect a meaningful regression.

## Pick cases by risk

- **Parser or policy:** valid synthetic input, malformed or conflicting fields, limits and the
  correct base for relative paths. Include absent metadata when it is supported.
- **Document engine:** visible results, deterministic ordering, filtering, range endpoints, byte
  limits and ambiguous decision numbers. Check exact edit counts and resulting bytes.
- **Filesystem or access:** a permitted operation and its denied counterpart. Check the response,
  every affected tree and any observable metadata. Include link aliases and nonexistent parents.
- **MCP or CLI:** validate the actual wire envelope or process contract at the edge. When
  integration checks are permitted, run a finite child process, capture streams separately and
  enforce a timeout.
- **Project binding:** use two roots with the same relative names, distinct sentinel text, different
  policies and separate modes. Verify no cross-session reads, writes, counts or schema choices.
- **Registry or client adapters:** isolate home and configuration directories. Test interrupted
  updates, unrelated settings, repeated operations and recovery from the previous state.

## Keep fixtures independent

Create only synthetic documents, policies and registrations. Use an isolated temporary root for
mutable state and dispose of files and processes even on failure. Do not read developer settings,
start a real client or borrow an adopter's checkout. Avoid external network, wall-clock timing and
test-order dependencies. Mock at a genuine boundary; prefer a real temporary filesystem for path
semantics.

## Keep the suite small

- Add tests for new behavior and a reproducer for a bug fix. Change existing tests only when their
  contract is affected. Do not add unrelated coverage as cleanup.
- Name each case for the outcome. Arrange, act, then assert. Use representative cases or a small
  table of distinct boundaries instead of one case per data field.
- Do not freeze prose, roadmap status, arbitrary file counts or internal call sequences. Avoid
  repeating the same assertion at every layer.
- Never skip or weaken a failing test to get a passing result. Explain deliberate contract changes
  and preserve regression coverage. Report unrelated gaps separately.

Use `pnpm exec vitest run <test-file>` for a focused test when applicable. Verify that the path
selects the intended scope. Use `pnpm test:boundaries` for changes affecting repository isolation.
For guidance-only edits, check formatting and references rather than adding tests for wording.
