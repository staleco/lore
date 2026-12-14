# Contributing to Lore

## Local setup

Select the Node.js version in [`.node-version`](.node-version). With Corepack available, run
`corepack enable pnpm` once, or install the exact pnpm version specified by `packageManager` in
[`package.json`](package.json). Then run `pnpm install --frozen-lockfile` from the repository root.
No build, client registration or sibling checkout is required.

| Command                   | Purpose                                                 |
| ------------------------- | ------------------------------------------------------- |
| `pnpm check`              | Run the full CI verification sequence locally.          |
| `pnpm format`             | Apply Prettier to the checkout; review the diff.        |
| `pnpm format:check`       | Check formatting without writing files.                 |
| `pnpm lint`               | Run ESLint with warnings treated as errors.             |
| `pnpm typecheck`          | Check TypeScript without emitting JavaScript.           |
| `pnpm test`               | Run all available Vitest suites once.                   |
| `pnpm test:boundaries`    | Check package, import and fixture boundaries.           |
| `pnpm test:mcp`           | Check startup, protocol, schemas, dispatch and framing. |
| `pnpm test:integration`   | Exercise the Node entrypoint over stdio.                |
| `pnpm test:compatibility` | Verify the document tool contract in both modes.        |
| `pnpm test:isolation`     | Exercise independent sessions and concurrent servers.   |

## Propose a change

1. Check [accepted decisions](docs/decisions/README.md) and the [roadmap](docs/plans/roadmap.md).
   For changes to ownership, isolation, distribution or compatibility, explain the trade-off in an
   ADR before implementing the new contract.
2. Keep the change small enough to review with its tests and documentation. Follow the
   [standards](docs/engineering/standards.md) and [test strategy](docs/engineering/testing.md).
3. Run `pnpm check`. For tooling changes, also verify a frozen install in a clean checkout.
4. Describe the change, evidence, compatibility impact and any recovery steps in the pull request.
   Include only synthetic inputs and sanitized output.

The CI workflow checks pull requests and pushes to `main` on Linux and macOS. Release preparation is
separate from merging a change. See [versioning and distribution](docs/decisions/0007-releases.md).
