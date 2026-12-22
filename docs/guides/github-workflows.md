# GitHub Actions workflows

Lore splits continuous integration, verification, release cutting and publication into ten focused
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

All four release and publication workflows start with top-level `permissions: {}`, grant the minimum
write scopes at the job level, and set `cancel-in-progress: false` so active releases or deployments
are never interrupted.

| Workflow                                                                             | Name                   | Triggers and inputs                                                                   | Branch / safety guard                                                             |
| ------------------------------------------------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| [`.github/workflows/release.yml`](../../.github/workflows/release.yml)               | `Release`              | `workflow_dispatch` (`dry_run`, `increment`, `dry_run_code`, `publish_docker`)        | Dry run on any branch; release requires a fresh `main` dispatch and matching code |
| [`.github/workflows/publish-docker.yml`](../../.github/workflows/publish-docker.yml) | `Publish Docker image` | `workflow_call` from Release or `workflow_dispatch` (`dry_run` default `true`, `tag`) | Dry runs on any branch; publishing requires `main` and a stable release tag       |
| [`.github/workflows/publish-npm.yml`](../../.github/workflows/publish-npm.yml)       | `Publish npm package`  | `workflow_dispatch` (`dry_run` default `true`, `tag`, `dry_run_code`)                 | Branch checks or a verified release at `main` or the matching protected tag       |
| [`.github/workflows/pages.yml`](../../.github/workflows/pages.yml)                   | `Publish Lore docs`    | `workflow_call` from Release or `workflow_dispatch` for checks, retries and previews  | Release dry runs on any branch; manual checks and deployments require `main`      |

## Path filters at a glance

Path-filtered workflows only run on pushes and pull requests when matching files change (all of them
also support manual `workflow_dispatch` on demand):

- **`docs-check.yml`**: `site/**`, `docs/**`, `packages/docs-public/**`, `lore.config.json`,
  `lore.public.config.json`, `scripts/docs/**`, `src/core/documents/audit.ts`,
  `src/cli/docsCheck.ts`, `src/cli/policy.ts`, `package.json`, `pnpm-lock.yaml`, `.node-version`,
  `.github/workflows/docs-check.yml`.
- **`security-audit.yml`**: `package.json`, `packages/*/package.json`, `site/package.json`,
  `pnpm-lock.yaml`, `.github/workflows/security-audit.yml` (plus weekly Monday 06:00 UTC schedule).
- **`container-smoke.yml`**: `Dockerfile`, `.dockerignore`, `.node-version`, `scripts/container/**`,
  `.github/workflows/container-smoke.yml`.
- **`tui.yml`**: `packages/lore-tui/**`, `src/core/**`, `src/diagnostics/**`, `src/mcp/**`,
  `src/skills/**`, `src/cli/tui*.ts`, `src/cli/skillProgress.ts`, `src/cli/policy.ts`,
  `src/cli/docsCheck.ts`, `src/cli/documents.ts`, `src/cli/documentArguments.ts`,
  `src/cli/output.ts`, `src/cli/status.ts`, `src/cli/doctor.ts`, `.github/workflows/tui.yml`.

## How workflows connect and trigger each other

Every Release dry run calls the docs and Docker workflows in parallel via `workflow_call`. A real
run calls docs and, when selected, Docker after creating the GitHub Release. Release holds the
`github-pages` concurrency lock through completion. Standalone docs runs take the same lock; nested
calls use a run-specific group. Live Docker runs share a separate publication lock so retries cannot
race other image pushes.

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
  │     └── Verify release candidate
  │           ├── Dry run Cloudflare docs → assemble → smoke every mount → check Worker assets
  │           └── Dry run Docker image → build and smoke AMD64 and ARM64
  │         Both pass → Confirm verified dry run → summary (code on main only)
  │
  ├── release.yml (dry_run=false, main only)
  │     └── Verify release candidate
  │           └── Publish GitHub Release
  │                 ├── Publish Cloudflare docs → verify and assemble → deploy → verify live
  │                 └── Publish Docker image (publish_docker=true) → verify → smoke → push
  │
  ├── publish-docker.yml (dry_run=true on any branch; dry_run=false on main)
  │     └── resolve commit → smoke both platforms → (live only) GHCR + SBOM + provenance
  │
  ├── publish-npm.yml (dry_run=true by default)
  │     └── check → install on Intel macOS → (live only) publish tested tarball → verify npm
  │
  └── pages.yml (main only, tag required)
        └── verify and assemble ──► (live only) deploy → verify live
```

### Trigger matrix

| Source event or workflow                                   | Automatically triggers                                                          | Does **not** trigger                                              |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Pull request opened or updated                             | `test.yml`, `hygiene.yml` (`hygiene` + `commits`), plus matching path workflows | Release, docs deployment, Docker and npm publication              |
| Push / merge to `main` by a developer                      | `test.yml`, `hygiene.yml` (`hygiene` only), plus matching path workflows        | Release, docs deployment, Docker and npm publication              |
| Weekly Monday 06:00 UTC schedule                           | `security-audit.yml`                                                            | All other workflows                                               |
| `release.yml` (`dry_run: true`)                            | `pages.yml` and `publish-docker.yml` in dry-run mode                            | Deployment, registry login and publication                        |
| `release.yml` (`dry_run: false`, uses `GITHUB_TOKEN`)      | `pages.yml` and optionally `publish-docker.yml`                                 | `test.yml`, `hygiene.yml`, `docs-check.yml`, `security-audit.yml` |
| GitHub Release published directly by a maintainer (UI/API) | Nothing                                                                         | All workflows                                                     |
| `publish-docker.yml` (manual or reusable)                  | Nothing                                                                         | All other workflows                                               |
| `publish-npm.yml` (manual dispatch)                        | Nothing                                                                         | All other workflows                                               |
| `pages.yml` (manual dispatch on `main`)                    | Internal verification and optional deployment jobs only                         | All other workflows                                               |

GitHub suppresses downstream `push` and `release` workflows for events emitted with `GITHUB_TOKEN`.
Release runs its own checks and explicitly calls the selected publication workflows.

## Shared composite action and scripts

- [`.github/actions/setup-node-pnpm/action.yml`](../../.github/actions/setup-node-pnpm/action.yml):
  Installs the pinned Node.js version from [`.node-version`](../../.node-version). Accepts
  `pnpm: 'true' | 'false'` (default `'true'`) and `install: 'true' | 'false'` (default `'false'`,
  which enables pnpm caching and runs `pnpm install --frozen-lockfile`).
- [`scripts/ci/check-hygiene.ts`](../../scripts/ci/check-hygiene.ts): Enforces top-level workflow
  `permissions`, 40-char SHA pinning across `.github/workflows/` and `.github/actions/`,
  `.node-version` ↔ `Dockerfile` parity, workspace manifest version parity and relative Markdown
  links across root docs, `docs/` and `packages/docs-public/`. Supports
  `--only sha|node-parity|version-parity|links`.
- [`scripts/ci/check-commits.ts`](../../scripts/ci/check-commits.ts): Validates Conventional Commit
  subjects on pull requests.
- [`scripts/release/sync-workspace-versions.ts`](../../scripts/release/sync-workspace-versions.ts)
  and [`scripts/release/extract-release-notes.ts`](../../scripts/release/extract-release-notes.ts):
  Synchronize private workspace versions (`packages/lore-tui/package.json`, `site/package.json`)
  with root `package.json` and extract the release section from
  [`CHANGELOG.md`](../../CHANGELOG.md).
- [`scripts/release/dry-run-candidate.ts`](../../scripts/release/dry-run-candidate.ts): Pins the
  dispatch SHA, previous version and bumped manifests for the docs and Docker runners.
- [`scripts/release/dry-run-code.ts`](../../scripts/release/dry-run-code.ts): Requires matching
  verification results before showing the code. Matches the release to the `main` commit, increment
  and proposed version from the dry run.
- [`scripts/release/handoff.ts`](../../scripts/release/handoff.ts): Checks the release artifact
  against the digest passed separately by the verification job.
- [`scripts/release/npm-dry-run.ts`](../../scripts/release/npm-dry-run.ts) and
  [`npm-publication.ts`](../../scripts/release/npm-publication.ts): Export the tested npm tarball,
  check release and registry eligibility, and verify the published package.
- [`scripts/container/publication.ts`](../../scripts/container/publication.ts): Selects the dry-run
  candidate or branch for local builds, or verifies a published release and selects GHCR tags.
- [`scripts/container/smoke-container.ts`](../../scripts/container/smoke-container.ts): Verifies
  container CLI version, `doctor` and fail-closed `--read-only` MCP startup.
- [`scripts/docs/smoke-site.ts`](../../scripts/docs/smoke-site.ts): Verifies the built Astro docs
  output in `site/dist/`.
- [`scripts/docs/publication/prepare.ts`](../../scripts/docs/publication/prepare.ts): Verifies
  release archives against protected tags and assembles the site against the live version index.
- [Prepare docs deployment](../../.github/actions/prepare-docs-deployment/action.yml): Checks the
  [Worker configuration](../../cloudflare.config.ts) and compares the staged assets with the
  assembly before publication.

## Common operator sequences

### Cut a release

1. **Prepare `main`:** Review CLI and MCP examples and replace **Unreleased** labels for behavior
   shipping in this release. Confirm the
   [Cloudflare origin](cloudflare.md#prerequisites-and-repository-setup) before the first dry run.
2. **Dry run on `main`:** Open **Actions → Release → Run workflow**, select `main` and keep **Dry
   run** checked. Choose **Version increment** (`AUTO` infers the bump from Conventional Commits).
   Leave **Dry-run confirmation code** blank. Both docs and Docker run even with **Publish Docker
   image** unchecked. Review the changelog in **Verify release candidate → Prepare bumped candidate
   in the runner**. After both checks pass, copy the 16-character code from the run summary or the
   **Dry-run confirmation code** notice. You can also find `dry_run_code=` in the **Confirm verified
   dry run** job log. Only `main` produces a code.
3. **Publish from `main`:** Complete the
   [Cloudflare prerequisites](cloudflare.md#prerequisites-and-repository-setup). Start a fresh run,
   uncheck **Dry run**, choose the same **Version increment** and paste the code into **Dry-run
   confirmation code**. Check **Publish Docker image** if you also want to publish the image. This
   option is ignored on dry runs. If `main`, the increment or the proposed version changes, repeat
   the dry run.

In Actions, the run name shows the mode, increment and branch. For example, look for
`Dry Run · AUTO · main`, `Release · MINOR · main` or `Release + Docker · MINOR · main`.

The code catches accidental changes between dispatches. It is reproducible from the three inputs and
does not prove that a previous run succeeded. Review the successful run before publishing.

### Read the release workflow graph

**Verify release candidate** runs `pnpm check`, prepares the file-only bump and syncs versions.
During a dry run, each build runner checks out the dispatch commit, applies the proposed version and
checks the manifests against the digest from verification. No published tag is needed.

- **Dry run Cloudflare docs** builds the candidate archive, restores history and the retained
  preview, assembles the site, smoke-tests every mount and checks the assets with
  `cf deploy --dry-run`.
- **Dry run Docker image** builds and loads `lore:smoke` separately for `linux/amd64` and
  `linux/arm64`. Both images must pass the [container checks](#publish-a-docker-image) with the
  proposed CLI version.
- **Confirm verified dry run** checks that docs and both platforms verified the same candidate. It
  lists the proposed version, commit and checks in one summary. Release dry runs skip Docker's
  per-build summaries and `.dockerbuild` uploads. If a check fails, inspect that job before
  repeating the dry run.

GitHub validates the permissions of reusable workflows even for skipped jobs. The calls allow the
scopes required by the live jobs, but every runner used in a dry run has only `contents: read`. Dry
runs skip the release, docs upload and deployment, GHCR login and image push.

For a real release, verification checks the confirmation code before committing the bump locally. It
builds the documentation archive from that revision and checks the complete site before uploading a
recovery artifact containing a one-commit Git bundle, the tag annotation, release notes and
documentation archive. A separate job output pins those files and the docs inputs by digest.

**Publish GitHub Release** checks the digest and release inputs on a fresh runner before importing
the commit. It verifies that the commit directly follows the dispatched revision and changes only
the version manifests and changelog. It pushes the tested commit and annotated tag atomically, then
creates the GitHub Release with just the documentation archive as its asset.

**Publish Cloudflare docs** and the optional **Publish Docker image** depend on successful GitHub
Release creation. Check the live verification result. If docs publication fails,
[retry docs](cloudflare.md#retry-a-pending-release) for that tag rather than repeating the release.

If the push succeeds but GitHub Release creation fails, keep the tag. Retrieve the matching
`release-recovery-vX.Y.Z` artifact within seven days and check the archive SHA-256 against the
protected tag's `Lore-Docs-Archive` line. With separate authorization, complete the release using
the saved notes and exact archive, then dispatch **Publish Lore docs** for that tag. Check for an
existing draft or partial upload first. Never overwrite an existing asset or repeat the bump as
recovery. If the verified bytes cannot be recovered, stop. The GitHub Release asset is the durable
copy.

### Publish a Docker image

1. Open **Actions → Publish Docker image → Run workflow**. Keep `dry_run: true`. Leave `tag` blank
   to test the selected branch before the first release, or enter the exact published `vX.Y.Z` tag
   to check a release. Review the planned tags and both smoke jobs. Dry runs do not log in to GHCR
   or push images.
2. For an approved push, confirm Actions can write packages and the repository can publish to the
   private GHCR package. Use `main`, the exact release tag and `dry_run: false`. The job uses
   `GITHUB_TOKEN` and does not change package visibility. Check the digest in the run summary.
3. If Docker fails after Release succeeds, start a **fresh** Docker dispatch for the same tag.
   Re-running an old job could reuse stale alias decisions. No new release or docs run is needed.

Both paths build the verified commit for `linux/amd64` and `linux/arm64`. The smoke jobs check the
CLI version, diagnostics, MCP startup without a policy and image contents. Only after both pass does
the write-enabled job rebuild that commit with SBOM and provenance and push to
`ghcr.io/<owner>/lore`. Use the digest to pin exact bytes across rebuilds.

For `v0.1.2`, the image gets `0.1.2` and `sha-<full-commit>`. Only the highest stable tag in the
`0.1` series gets `0.1`; only the highest stable tag overall gets `latest`. Keep release tags
protected and use this workflow as the only writer. If the tag inventory cannot be verified within
ten pages of 100 entries, the workflow stops before publishing. See
[ADR 0013](../decisions/0013-container-distribution.md).

### Publish the npm package

**Publish npm package** runs separately from Release. It targets `@staleco/lore` on Intel macOS. For
an early check, run it on a branch with **Dry run** checked and both text inputs empty. This skips
release and registry lookups and issues no code.

#### First-time setup

1. Confirm control of the `@staleco` npm scope, package name, public access and publishing rights.
   The source repository must be public for npm provenance. Protect `main` and stable tags against
   unauthorized changes. Configure the GitHub `npm` environment with required reviewers and restrict
   deployments to `main` and protected release tags.
2. npm trusted publishing requires an existing package. If the name is new, a separately authorized
   maintainer with 2FA can use [npm staged publishing](https://docs.npmjs.com/staged-publishing/)
   with npm 11.15.0 or later and a reviewed generated tarball. Staging a new name creates a **public
   `0.0.0-stage` placeholder**. Do not approve a staged copy of the version intended for this
   workflow. Resolve pending stages and verify the public registration before continuing.
3. When ready to publish, configure an
   [npm trusted publisher](https://docs.npmjs.com/trusted-publishers/) for GitHub Actions: owner
   `staleco`, repository `lore`, workflow `publish-npm.yml`, environment `npm`. Allow direct
   `npm publish`. New configurations expire without a successful first publish within two days. No
   npm token is needed.

#### Verify and publish a release

1. Choose a reviewed, published stable GitHub release containing this workflow. Dispatch from `main`
   while it points at the release commit, or use the matching protected tag if `main` has advanced.
   GitHub uses the dispatch SHA for provenance. Enter the exact `vX.Y.Z` in **tag**, keep **Dry
   run** checked and leave **dry_run_code** blank. For example, to dispatch from a tag:

   ```sh
   gh workflow run publish-npm.yml --ref v0.1.0 -f tag=v0.1.0 -f dry_run=true
   ```

2. Review the summary and seven-day tarball artifact. On `macos-26-intel` the workflow runs a frozen
   install, `pnpm check` and the
   [native smoke checks](../plans/npm-distribution.md#3-verify-the-installed-artifact). It validates
   the annotated tag, commit, workspace versions and GitHub Release. It rejects an already published
   version or a downgrade. If the public package is absent, complete setup and repeat the dry run.
   An eligible result shows a 16-character npm code in the summary, notice and log. It binds the
   tag, commit and tarball integrity; it does not prove npm permissions.
3. For an authorized publication, start a **fresh** dispatch with the same ref and tag, uncheck
   **Dry run** and paste the npm code. Review the `npm` environment deployment. Verification runs
   again. The publish job downloads the exact tested artifact, checks its SHA-512 integrity and
   confirmation, rechecks the release and registry, then uses OIDC to publish with provenance. Only
   this job receives `id-token: write`.
4. Confirm the public version, `latest` and integrity in the summary. Review provenance on npm. If
   publication or the final check fails, inspect the registry first: the version may already be
   public. Never retry an existing version. For an unpublished version, correct the failure and
   start a fresh dry run. See [rollback](../plans/npm-distribution.md#4-publish-and-recover) for
   restoring an earlier installation.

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
- [Publish with Cloudflare Workers Static Assets](cloudflare.md)
- [ADR 0007: Independent versioning and local distribution](../decisions/0007-releases.md)
- [ADR 0013: Container distribution](../decisions/0013-container-distribution.md)
