# Stabilization and 1.0 readiness

**Local pre-1.0 preparation — not a 1.0 readiness claim.** This ledger maps the
[roadmap](roadmap.md#delivery-sequence) Phase 7 and 8 exit criteria to current local evidence and
remaining proof. It does not change the private package boundary, client support or versioning
policy ([ADR 0007](../decisions/0007-releases.md)).

## Evidence by exit criterion

| Phase | Criterion                                                                 | Local evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                | Remaining proof                                                                                                                                             |
| ----- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 7     | Measure performance                                                       | The [performance baseline](../engineering/performance.md) records synthetic engine, registry and cold MCP timings, including `audit_docs`. [`scripts/bench/engine.ts`](../../scripts/bench/engine.ts) creates and removes a disposable tree, and [`tests/ci/bench.test.ts`](../../tests/ci/bench.test.ts) checks structured output.                                                                                                                           | Figures are single-machine reference measurements, not CI pass/fail gates. Rerun after material changes.                                                    |
| 7     | Exercise upgrades and recovery                                            | The [stabilization suite](../../tests/compatibility/stabilization.test.ts) covers abandoned staging files and locks, schema v1 upgrade/downgrade, offline or redirected checkouts and independent bucketed/flat policies. The [contract freeze suite](../../tests/compatibility/contractFreeze.test.ts) covers upgrading and rolling back one project policy while a second live MCP session continues.                                                       | Live client upgrade, reconnection and restoration evidence remains external.                                                                                |
| 7     | Complete a client compatibility matrix                                    | [Client compatibility](../reference/client-compatibility.md) records evidence by client and level, readiness criteria and the next proof required.                                                                                                                                                                                                                                                                                                            | No client has verified support. OpenCode V2 is at level 4 with remaining Level 5 checks delayed until upgraded hardware; five other clients are at level 2. |
| 7     | Use Lore's own docs as another project once safe                          | [Lore's policy](../../lore.config.json) serves `docs/` read-only. [`.github/workflows/docs-check.yml`](../../.github/workflows/docs-check.yml) runs `lore policy check` and `lore docs check --errors-only` on the repository docs.                                                                                                                                                                                                                           | This is one self-check, not two-project acceptance. Real adopter use remains external.                                                                      |
| 7     | Collect adopter results                                                   | [Adoption and rollback](roadmap.md#adoption-and-rollback) defines the one-client pilot and restoration sequence.                                                                                                                                                                                                                                                                                                                                              | The StaleHub pilot and its rollback evidence require separate authorization and have not started.                                                           |
| 8     | Document stable CLI, registry and MCP contracts                           | The [CLI reference](../reference/cli.md), [registry format](../reference/registry.md) and [MCP compatibility contract](../reference/mcp-compatibility.md) define observable behavior. The [contract freeze suite](../../tests/compatibility/contractFreeze.test.ts), [CLI JSON contract](../../tests/compatibility/cliJsonContract.test.ts) and [MCP tool contract](../../tests/compatibility/mcpContract.test.ts) check it against independent expectations. | These contracts cover current local pre-1.0 behavior. Contract changes must update the reference docs and freeze suites together.                           |
| 8     | Obtain acceptance from two projects with different policies               | The stabilization and contract freeze suites exercise two independent synthetic projects with different policies, modes and ADR layouts.                                                                                                                                                                                                                                                                                                                      | Maintainer acceptance from two real projects with different policies is outstanding and cannot be inferred from synthetic tests.                            |
| 8     | Demonstrate upgrading or restoring one project without disrupting another | The contract freeze suite upgrades and rolls back one project policy while a second live writable MCP session continues serving the other project.                                                                                                                                                                                                                                                                                                            | Live client sessions and deployed adopter setups are not exercised locally.                                                                                 |
| 8     | Decide distribution and release                                           | [ADR 0007](../decisions/0007-releases.md) keeps `@staleco/lore` private and requires a separate public or packaged distribution decision. The container proposal remains [proposed ADR 0013](../decisions/0013-container-distribution.md).                                                                                                                                                                                                                    | Public distribution, container acceptance, platform TUI package publication and a 1.0 release decision remain separate maintainer decisions.                |

## Outstanding gates

- **Two-project acceptance:** requires maintainer evidence from two real projects with different
  policies.
- **Verified client support:** build the remaining OpenCode Level 5 evidence after the
  [hardware upgrade](roadmap.md#after-a-mac-upgrade); other clients remain paused until their
  isolation and launch prerequisites are verified.
- **Adopter pilot and rollback:** requires separate authorization under
  [adoption and rollback](roadmap.md#adoption-and-rollback).
- **Distribution decisions:** public package distribution, the proposed container image and platform
  TUI `optionalDependencies` publication remain gated by [ADR 0007](../decisions/0007-releases.md)
  and [ADR 0013](../decisions/0013-container-distribution.md).
- **Client-specific slash-command installation:** remains deferred under
  [ADR 0016](../decisions/0016-developer-enablement-skills.md) until clients reach verified support.
  Opt-in local progress storage remains local under
  [ADR 0017](../decisions/0017-optional-learning-progress.md).

## Local verification

Run the focused suites from the repository root:

```sh
pnpm exec vitest run tests/compatibility/ --no-file-parallelism
```

`pnpm test:compatibility` covers the stabilization, contract freeze and CLI JSON contract checks.
The full `pnpm check` gate, documentation link checks, Go tests and benchmark runs remain
developer-owned commands under [AGENTS.md](../../AGENTS.md). See
[testing](../engineering/testing.md) for suite locations and fixture rules.
