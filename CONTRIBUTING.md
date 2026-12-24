# Contributing to Lore

## Local setup

Select the Node.js version in [`.node-version`](.node-version). With Corepack available, run
`corepack enable pnpm` once, or install the exact pnpm version specified by `packageManager` in
[`package.json`](package.json). Then run `pnpm install --frozen-lockfile` from the repository root.
The repository uses a `pnpm` workspace ([`pnpm-workspace.yaml`](pnpm-workspace.yaml)) keeping root
`@staleco/lore` dependency-free. No build, Go toolchain, client registration or sibling checkout is
required to work on the Node.js core, CLI, registry or MCP server.

If you are working on or running the optional Go Charm TUI companion (`packages/lore-tui`,
[ADR 0014](docs/decisions/0014-charm-tui-package.md)), also install Go matching
[`packages/lore-tui/go.mod`](packages/lore-tui/go.mod) (`1.26.0` or newer) and run
`pnpm run build:tui` to compile the local binary. See the
[Charm TUI guide](packages/docs-public/guides/charm-tui.md).

For optional [per-user CLI setup](packages/docs-public/reference/cli.md#cli-setup), preview
`pnpm run install:cli` from a stable checkout. Use `pnpm run uninstall:cli` to preview removal. Both
require `--apply` to write. For development, `pnpm lore` runs directly from the checkout. Test setup
with `pnpm exec vitest run tests/installation/ --no-file-parallelism` using disposable homes.

| Command                    | Purpose                                                                |
| -------------------------- | ---------------------------------------------------------------------- |
| `pnpm check`               | Run the full CI verification sequence locally.                         |
| `pnpm check:hygiene`       | Check workflow SHA pins, Node/version parity and doc links.            |
| `pnpm run check:versions`  | Check workspace `package.json` version parity with root manifest.      |
| `pnpm run docs:smoke`      | Smoke-test built Astro docs site (`scripts/docs/smoke-site.ts`).       |
| `pnpm run container:smoke` | Smoke-test built `lore:smoke` OCI image (`scripts/container/`).        |
| `pnpm format`              | Apply Biome formatting to the checkout; review the diff.               |
| `pnpm format:check`        | Check formatting without writing files.                                |
| `pnpm lint`                | Run Biome linting with warnings treated as errors.                     |
| `pnpm typecheck`           | Check TypeScript without emitting JavaScript.                          |
| `pnpm package:npm`         | Build and inspect a local Intel macOS npm tarball with npm offline.    |
| `pnpm smoke:npm`           | Verify offline installation, use and removal on a native Intel Mac.    |
| `pnpm test`                | Run all available Vitest suites once.                                  |
| `pnpm run build:tui`       | Build the optional Go Charm TUI binary locally (requires Go).          |
| `pnpm run bench`           | Run synthetic engine, registry and cold MCP performance benchmarks.    |
| `pnpm run test:go`         | Run Go unit, MCP integration, debuglog and wizard tests (requires Go). |
| `pnpm test:boundaries`     | Check package, import and fixture boundaries.                          |
| `pnpm test:mcp`            | Check startup, protocol, schemas, dispatch and framing.                |
| `pnpm test:cli`            | Check CLI parsing, output streams and exit statuses.                   |
| `pnpm test:diagnostics`    | Check binding, probe lifecycle and findings.                           |
| `pnpm test:clients`        | Check client inspection and OpenCode plugin recovery.                  |
| `pnpm test:registry`       | Check registration, linking and safe persistence.                      |
| `pnpm test:integration`    | Exercise the CLI and MCP entrypoints in Node.                          |
| `pnpm test:compatibility`  | Verify tool contracts and diagnostic evidence.                         |
| `pnpm test:isolation`      | Exercise independent sessions, servers and probes.                     |

## Propose a change

Client tests use synthetic homes and a simulated host. Run the
[OpenCode harness checks](docs/engineering/testing.md#opencode-adapter-checks) when changing
publication, supervision or cleanup. Review the
[client verification requirements](packages/docs-public/reference/client-compatibility.md) before
proposing support for any client.

Keep contributor guides, decisions, plans and engineering standards in [docs/](docs/README.md). Edit
user-facing Markdown in [packages/docs-public/](packages/docs-public/README.md). CI checks each tree
with its own policy; only the public tree feeds Astro.

1. Check [accepted decisions](docs/README.md) and the [roadmap](docs/plans/roadmap.md). For changes
   to ownership, isolation, distribution or compatibility, explain the trade-off in an ADR before
   implementing the new contract.
2. Keep the change small enough to review with its tests and documentation. Follow the
   [standards](docs/engineering/standards.md) and [test strategy](docs/engineering/testing.md).
3. Run `pnpm check`. For tooling changes, also verify a frozen install in a clean checkout.
4. Describe the change, evidence, compatibility impact and any recovery steps in the pull request.
   Include only synthetic inputs and sanitized output.

Continuous integration is split into focused workflows (see the
[GitHub Actions workflows guide](docs/guides/github-workflows.md) for the full trigger map,
connection diagram and release runbook):

- [`.github/workflows/test.yml`](.github/workflows/test.yml) runs a Linux static gate
  (`pnpm format:check`, `pnpm lint`, `pnpm typecheck`) followed by Linux and macOS `pnpm test` on
  pushes to `main` and pull requests.
- [`.github/workflows/hygiene.yml`](.github/workflows/hygiene.yml) checks workflow and
  composite-action SHA pinning, Node/Dockerfile and workspace version parity, relative documentation
  links and PR Conventional Commits.
- [`.github/workflows/docs-check.yml`](.github/workflows/docs-check.yml) verifies both documentation
  policies and audits their Markdown (`lore policy check`, `lore docs check --errors-only`), then
  builds and smoke-tests the Astro site (`pnpm run docs:build`, `pnpm run docs:smoke`, read-only
  without deploying) when docs or site files change.
- [`.github/workflows/container-smoke.yml`](.github/workflows/container-smoke.yml) runs a
  non-pushing container build and smoke test when container files change or via manual
  `workflow_dispatch`.
- [`.github/workflows/tui.yml`](.github/workflows/tui.yml) triggers on changes under
  `packages/lore-tui/`, `src/mcp/`, `src/skills/`, `src/cli/tui*.ts` or `src/cli/skillProgress.ts`,
  verifying `gofmt`, running `go test -v ./...` and cross-compiling smoke binaries for
  `darwin/amd64`, `darwin/arm64`, `linux/amd64` and `linux/arm64`.

During the personal MVP, [dependency audits](docs/guides/github-workflows.md#dependency-audits) are
optional and run locally.

Each release verifies the assembled documentation site before publication and automatically calls
[`.github/workflows/pages.yml`](.github/workflows/pages.yml) to deploy the tested snapshot. See the
[Cloudflare guide](docs/guides/cloudflare.md) for setup and recovery. Use Conventional Commits
(supported by Python Commitizen in [`.cz.toml`](.cz.toml)); [CHANGELOG.md](CHANGELOG.md) is
generated from commit history on version bumps rather than hand-written during ordinary work.
Releases are triggered manually via **Actions → Release → Run workflow**
([`.github/workflows/release.yml`](.github/workflows/release.yml), defaulting to `dry_run: true`,
which can run on any branch). Every dry run checks the assembled Worker assets, builds and
smoke-tests the candidate Docker image on AMD64 and ARM64, and verifies the bumped npm package on
Intel macOS. On `main`, follow **Settings for your release** in the successful dry-run summary.
Start a fresh run at the same commit, uncheck **Dry run** and copy the
[confirmation code](docs/guides/github-workflows.md#cut-a-release). Match **Version increment** and
**Publish npm package** exactly. You can decide whether to publish Docker at release time.

From the unreleased `0.0.0` baseline, use **AUTO** and confirm the candidate is `v0.1.1`. npm
reserves the withdrawn `0.1.0` permanently. Leave the bump and changelog to Release. Check the
[replacement release prerequisites](docs/guides/github-workflows.md#after-an-npm-withdrawal) before
publishing.

For approved GHCR distribution, enable `publish_docker` on a real release or dispatch
[Publish Docker image](.github/workflows/publish-docker.yml) separately on `main` with the exact
published tag. Both paths test the release commit on AMD64 and ARM64 before pushing. See
[Docker verification and retries](docs/guides/github-workflows.md#publish-a-docker-image),
[versioning and distribution](docs/decisions/0007-releases.md) and
[container distribution](docs/decisions/0013-container-distribution.md).

For npm, check **Publish npm package** in both runs. It defaults to off. Review the detected method
in the dry-run summary: `bootstrap` stages the first version for approval on npm with 2FA; `publish`
uses trusted publishing for an existing package. Release triggers
[Publish npm package](.github/workflows/publish-npm.yml) from the new tag with the exact tested
tarball. Follow the [npm publication guide](docs/guides/github-workflows.md#publish-the-npm-package)
for setup, approval and recovery.
