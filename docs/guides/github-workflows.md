# GitHub Actions workflows

Lore splits continuous integration, verification, release cutting and publication into nine focused
workflows under [`.github/workflows/`](../../.github/workflows/test.yml). Every workflow declares
explicit top-level `permissions`, pins third-party actions to full 40-character commit SHAs and
reuses the shared
[`.github/actions/setup-node-pnpm`](../../.github/actions/setup-node-pnpm/action.yml) composite
action for Node.js ([`.node-version`](../../.node-version)) and pnpm
([`package.json`](../../package.json)).

## Workflow inventory

### Automated verification (read-only)

All six verification workflows run with `permissions: contents: read`, never push or deploy, cancel
superseded PR runs automatically and never cancel in-progress runs on `main`.

| Workflow                                                                               | Name                        | Triggers                                                                                              | Jobs and checks                                                                                    |
| -------------------------------------------------------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| [`.github/workflows/test.yml`](../../.github/workflows/test.yml)                       | `Test & Static Checks`      | `push` (`main`), `pull_request`, `workflow_dispatch`                                                  | `static` (`format:check`, `lint`, `typecheck` on Linux) → `test` (`pnpm test` on Linux and macOS)  |
| [`.github/workflows/hygiene.yml`](../../.github/workflows/hygiene.yml)                 | `Repo Hygiene & PR Commits` | `push` (`main`), `pull_request`, `workflow_dispatch`                                                  | `hygiene` (`scripts/ci/check-hygiene.ts`); `commits` (PR only: `scripts/ci/check-commits.ts`)      |
| [`.github/workflows/docs-check.yml`](../../.github/workflows/docs-check.yml)           | `Docs Build & Smoke`        | `push` (`main`), `pull_request` (docs/site/policy/audit paths), `workflow_dispatch`                   | `docs` (`lore policy check`, `lore docs check --errors-only`, `docs:build`, `docs:smoke`)          |
| [`.github/workflows/security-audit.yml`](../../.github/workflows/security-audit.yml)   | `Dependency Audit`          | `schedule` (Mon 06:00 UTC), `push` (`main`), `pull_request` (manifests/lockfile), `workflow_dispatch` | `audit` (`pnpm audit --audit-level=high`)                                                          |
| [`.github/workflows/container-smoke.yml`](../../.github/workflows/container-smoke.yml) | `Container Smoke Test`      | `push` (`main`), `pull_request` (container paths), `workflow_dispatch`                                | `smoke` (`node-parity`, non-pushing `docker/build-push-action` `load: true`, `smoke-container.ts`) |
| [`.github/workflows/tui.yml`](../../.github/workflows/tui.yml)                         | `Charm TUI`                 | `push` (`main`), `pull_request` (TUI/MCP/skills/CLI TUI paths), `workflow_dispatch`                   | `test-and-cross-compile` (`gofmt`, `go test -v ./...`, 4-target Go cross-compile smoke build)      |

### Release and publication (manual or release-triggered)

All three release and publication workflows start with top-level `permissions: {}`, grant the
minimum write scopes at the job level, and set `cancel-in-progress: false` so active releases or
deployments are never interrupted.

| Workflow                                                                             | Name                   | Triggers and inputs                                                                        | Branch / safety guard                                                                |
| ------------------------------------------------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| [`.github/workflows/release.yml`](../../.github/workflows/release.yml)               | `Release`              | `workflow_dispatch` (`dry_run` default `true`, `increment` default `AUTO`, `reviewed_sha`) | Dry run on any branch; publication requires reviewed `main` and the recovery gate    |
| [`.github/workflows/docker-publish.yml`](../../.github/workflows/docker-publish.yml) | `Publish Docker image` | `release` (`published`) and `workflow_dispatch` (`dry_run` default `true`, `tag` optional) | `dry_run: true` runs on any branch without pushing; `dry_run: false` requires `main` |
| [`.github/workflows/pages.yml`](../../.github/workflows/pages.yml)                   | `Publish Lore docs`    | `workflow_call` from Release or `workflow_dispatch` for checks, retries and previews       | `main` only; dry runs verify the complete site and stop before upload                |

## Path filters at a glance

Path-filtered workflows only run on pushes and pull requests when matching files change (all of them
also support manual `workflow_dispatch` on demand):

- **`docs-check.yml`**: `site/**`, `docs/**`, `lore.config.json`, `scripts/docs/**`,
  `src/core/documents/audit.ts`, `src/cli/docsCheck.ts`, `src/cli/policy.ts`, `package.json`,
  `pnpm-lock.yaml`, `.node-version`, `.github/workflows/docs-check.yml`.
- **`security-audit.yml`**: `package.json`, `packages/*/package.json`, `site/package.json`,
  `pnpm-lock.yaml`, `.github/workflows/security-audit.yml` (plus weekly Monday 06:00 UTC schedule).
- **`container-smoke.yml`**: `Dockerfile`, `.dockerignore`, `.node-version`, `scripts/container/**`,
  `.github/workflows/container-smoke.yml`.
- **`tui.yml`**: `packages/lore-tui/**`, `src/core/**`, `src/diagnostics/**`, `src/mcp/**`,
  `src/skills/**`, `src/cli/tui*.ts`, `src/cli/skillProgress.ts`, `src/cli/policy.ts`,
  `src/cli/docsCheck.ts`, `src/cli/documents.ts`, `src/cli/documentArguments.ts`,
  `src/cli/output.ts`, `src/cli/status.ts`, `src/cli/doctor.ts`, `.github/workflows/tui.yml`.

## How workflows connect and trigger each other

Release calls Pages directly with `workflow_call` after creating the GitHub Release. The caller
holds the `github-pages` concurrency lock through deployment and verification. Standalone Pages runs
take the same lock; nested calls use a run-specific group to avoid waiting on their caller.

```text
PR or push to main (human / merge)
  ├── always ────────────► test.yml (static ──► test [linux, macos])
  ├── always ────────────► hygiene.yml (hygiene; commits on PR only)
  ├── docs/site paths ───► docs-check.yml (policy check + docs check + docs:build + docs:smoke)
  ├── manifest/lockfile ─► security-audit.yml (pnpm audit)
  ├── container paths ───► container-smoke.yml (node-parity + build + smoke)
  └── TUI/MCP/skill ─────► tui.yml (gofmt + go test + 4-arch smoke build)

Weekly cron (Mon 06:00 UTC)
  └── schedule ──────────► security-audit.yml (pnpm audit)

Manual workflow_dispatch
  ├── release.yml (dry_run=true, any branch)
   │     └── pnpm check + bump preview + runner-only archive and complete site check
  │
  ├── release.yml (dry_run=false, main only)
   │     └── checks + bump + commit + full site check + tag + push + release asset
   │           └── pages.yml (workflow_call) → verify → reserve → deploy → verify live → finalize
  │
  ├── docker-publish.yml (dry_run=true on any branch; dry_run=false on main)
  │     └── node-parity + single-arch smoke ──► (if push) multi-arch GHCR + SBOM + provenance
  │
  └── pages.yml (main only, tag required)
         └── verify and assemble ──► (live only) reserve → deploy → verify live → finalize

Human-published GitHub Release (UI / API with user credentials)
  └── on: release [published] ──► docker-publish.yml (builds, smoke-tests, pushes to GHCR)
```

### Trigger matrix

| Source event or workflow                                   | Automatically triggers                                                          | Does **not** trigger                                                                                 |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Pull request opened or updated                             | `test.yml`, `hygiene.yml` (`hygiene` + `commits`), plus matching path workflows | `pages.yml`, `release.yml`, `docker-publish.yml`                                                     |
| Push / merge to `main` by a developer                      | `test.yml`, `hygiene.yml` (`hygiene` only), plus matching path workflows        | `pages.yml`, `release.yml`, `docker-publish.yml`                                                     |
| Weekly Monday 06:00 UTC schedule                           | `security-audit.yml`                                                            | All other workflows                                                                                  |
| `release.yml` (`dry_run: true`)                            | Nothing (candidate changes stay in the runner)                                  | All other workflows                                                                                  |
| `release.yml` (`dry_run: false`, uses `GITHUB_TOKEN`)      | `pages.yml` via an explicit reusable workflow call                              | `test.yml`, `hygiene.yml`, `docs-check.yml`, `security-audit.yml`, `docker-publish.yml` (suppressed) |
| GitHub Release published directly by a maintainer (UI/API) | `docker-publish.yml` (`on: release: [published]`)                               | `release.yml`, `pages.yml`                                                                           |
| `docker-publish.yml` (manual or release-triggered)         | Nothing                                                                         | All other workflows                                                                                  |
| `pages.yml` (manual dispatch on `main`)                    | Internal verification and optional deployment jobs only                         | All other workflows                                                                                  |

### Why `release.yml` does not trigger `docker-publish.yml`

By design, GitHub Actions prevents infinite workflow loops by ignoring new `push`, `tag` and
`release` events emitted using the default `GITHUB_TOKEN`. Because
[`.github/workflows/release.yml`](../../.github/workflows/release.yml) authenticates its `git push`
and `gh release create` calls with `${{ github.token }}`:

1. Pushing the `chore(release): vX.Y.Z` commit and `vX.Y.Z` tag does **not** re-run `test.yml`,
   `hygiene.yml`, `docs-check.yml` or `security-audit.yml` (the release workflow already runs
   `pnpm check`, `version-parity` and `pnpm format:check` before pushing).
2. Creating the GitHub Release does **not** automatically trigger
   [`.github/workflows/docker-publish.yml`](../../.github/workflows/docker-publish.yml).

If a maintainer publishes a GitHub Release manually in the GitHub UI (or via an external user
token), `docker-publish.yml` **does** trigger automatically via `on: release: [published]`.

## Shared composite action and scripts

- [`.github/actions/setup-node-pnpm/action.yml`](../../.github/actions/setup-node-pnpm/action.yml):
  Installs the pinned Node.js version from [`.node-version`](../../.node-version). Accepts
  `pnpm: 'true' | 'false'` (default `'true'`) and `install: 'true' | 'false'` (default `'false'`,
  which enables pnpm caching and runs `pnpm install --frozen-lockfile`).
- [`scripts/ci/check-hygiene.ts`](../../scripts/ci/check-hygiene.ts): Enforces top-level workflow
  `permissions`, 40-char SHA pinning across `.github/workflows/` and `.github/actions/`,
  `.node-version` ↔ `Dockerfile` parity, workspace manifest version parity and relative Markdown
  links across root docs and `docs/`. Supports `--only sha|node-parity|version-parity|links`.
- [`scripts/ci/check-commits.ts`](../../scripts/ci/check-commits.ts): Validates Conventional Commit
  subjects on pull requests.
- [`scripts/release/sync-workspace-versions.ts`](../../scripts/release/sync-workspace-versions.ts)
  and [`scripts/release/extract-release-notes.ts`](../../scripts/release/extract-release-notes.ts):
  Synchronize private workspace versions (`packages/lore-tui/package.json`, `site/package.json`)
  with root `package.json` and extract the release section from
  [`CHANGELOG.md`](../../CHANGELOG.md).
- [`scripts/container/smoke-container.ts`](../../scripts/container/smoke-container.ts): Verifies
  container CLI version, `doctor` and fail-closed `--read-only` MCP startup.
- [`scripts/docs/smoke-site.ts`](../../scripts/docs/smoke-site.ts): Verifies the built Astro docs
  output in `site/dist/`.

## Common operator sequences

### Cut a release

1. **Dry run first (any branch or `main`):** Provision the
   [Pages state branch](github-pages.md#prerequisites-and-repository-setup) first. Open **Actions →
   Release → Run workflow**, keep `dry_run: true`, choose `increment` (`AUTO` or an explicit bump)
   and inspect the job summary for the proposed version and changelog preview. The runner also
   applies the file-only bump, syncs versions and checks the candidate archive together with the
   full site. It creates no commit, tag, upload or release.
2. **Cut the release on `main`:** Complete the
   [Pages prerequisites](github-pages.md#prerequisites-and-repository-setup). Review CLI and MCP
   examples and replace **Unreleased** labels for behavior shipping in this release. Supply the
   reviewed full `main` commit as `reviewed_sha` and set `dry_run: false`. After `pnpm check`,
   Commitizen and version synchronization, the workflow commits the candidate locally, builds its
   docs and verifies the archive, root and every version. Only then does it push the release commit
   and annotated tag atomically and create the GitHub Release with its documentation asset. Pages
   automatically verifies and deploys that snapshot. Check the live verification and promotion
   results. If publication fails, [retry Pages](github-pages.md#retry-a-pending-release) for that
   tag rather than repeating the release.
3. **Publish the container image (if distributing OCI images):** Run **Actions → Publish Docker
   image → Run workflow** on `main` with `dry_run: true` to verify, then `dry_run: false` to push
   the multi-arch image to GHCR. See [ADR 0013](../decisions/0013-container-distribution.md).

If the push succeeds but GitHub Release creation fails, keep the tag. Retrieve the matching
`release-recovery-vX.Y.Z` artifact within seven days and check the archive SHA-256 against the
protected tag's `Lore-Docs-Archive` line. With separate authorization, complete the release using
the saved notes and exact archive, then dispatch Pages manually for that tag. Check for an existing
draft or partial upload first. Never overwrite an existing asset or repeat the bump as recovery. If
the verified bytes cannot be recovered, stop. The GitHub Release asset is the durable copy.

### Branch protection status checks

If `main` enforces required GitHub status checks, require only unconditional jobs so path-filtered
workflows do not block unrelated PRs:

- `static` (`Test & Static Checks`)
- `test (ubuntu-latest)` and `test (macos-latest)` (`Test & Static Checks`)
- `hygiene` and `commits` (`Repo Hygiene & PR Commits`)

Path-filtered workflows (`docs`, `audit`, `smoke`, `test-and-cross-compile`) are skipped when their
paths are untouched and should not be marked as globally required checks.

## Related references

- [Contributing guide](../../CONTRIBUTING.md)
- [Publish with GitHub Pages](github-pages.md)
- [ADR 0007: Independent versioning and local distribution](../decisions/0007-releases.md)
- [ADR 0013: Container distribution](../decisions/0013-container-distribution.md)
