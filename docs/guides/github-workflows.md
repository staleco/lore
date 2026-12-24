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

All five verification workflows run with `permissions: contents: read`, never push or deploy, cancel
superseded PR runs automatically and never cancel in-progress runs on `main`.

| Workflow                                                                               | Name                        | Triggers                                                                            | Jobs and checks                                                                                    |
| -------------------------------------------------------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| [`.github/workflows/test.yml`](../../.github/workflows/test.yml)                       | `Test & Static Checks`      | `push` (`main`), `pull_request`, `workflow_dispatch`                                | `static` (`format:check`, `lint`, `typecheck` on Linux) → `test` (`pnpm test` on Linux and macOS)  |
| [`.github/workflows/hygiene.yml`](../../.github/workflows/hygiene.yml)                 | `Repo Hygiene & PR Commits` | `push` (`main`), `pull_request`, `workflow_dispatch`                                | `hygiene` (`scripts/ci/check-hygiene.ts`); `commits` (PR only: `scripts/ci/check-commits.ts`)      |
| [`.github/workflows/docs-check.yml`](../../.github/workflows/docs-check.yml)           | `Docs Build & Smoke`        | `push` (`main`), `pull_request` (docs/site/policy/audit paths), `workflow_dispatch` | `docs` (`lore policy check`, `lore docs check --errors-only`, `docs:build`, `docs:smoke`)          |
| [`.github/workflows/container-smoke.yml`](../../.github/workflows/container-smoke.yml) | `Container Smoke Test`      | `push` (`main`), `pull_request` (container paths), `workflow_dispatch`              | `smoke` (`node-parity`, non-pushing `docker/build-push-action` `load: true`, `smoke-container.ts`) |
| [`.github/workflows/tui.yml`](../../.github/workflows/tui.yml)                         | `Charm TUI`                 | `push` (`main`), `pull_request` (TUI/MCP/skills/CLI TUI paths), `workflow_dispatch` | `test-and-cross-compile` (`gofmt`, `go test -v ./...`, 4-target Go cross-compile smoke build)      |

### Release and publication (manual or release-triggered)

All four release and publication workflows start with top-level `permissions: {}`, grant the minimum
write scopes at the job level, and set `cancel-in-progress: false` so active releases or deployments
are never interrupted.

| Workflow                                                                             | Name                   | Triggers and inputs                                                                   | Branch / safety guard                                                             |
| ------------------------------------------------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| [`.github/workflows/release.yml`](../../.github/workflows/release.yml)               | `Release`              | Manual dry run or release with increment, code, `publish_docker` and `publish_npm`    | Dry run on any branch; release requires a fresh `main` dispatch and matching code |
| [`.github/workflows/publish-docker.yml`](../../.github/workflows/publish-docker.yml) | `Publish Docker image` | `workflow_call` from Release or `workflow_dispatch` (`dry_run` default `true`, `tag`) | Dry runs on any branch; publishing requires `main` and a stable release tag       |
| [`.github/workflows/publish-npm.yml`](../../.github/workflows/publish-npm.yml)       | `Publish npm package`  | Release dispatch or exact retry (`release_run`, `mode`, `integrity`)                  | Protected tag, original Release run and confirmed artifact only                   |
| [`.github/workflows/pages.yml`](../../.github/workflows/pages.yml)                   | `Publish Lore docs`    | `workflow_call` from Release or `workflow_dispatch` for checks, retries and previews  | Release dry runs on any branch; manual checks and deployments require `main`      |

## Dependency audits

Automated dependency audits are deferred during the personal MVP. GitHub Actions ignores the
[saved workflow](../../.github/saved/security-audit.yml) outside `.github/workflows/`, so it has no
scheduled runs, push or pull request checks, or manual dispatch.

To check the lockfile locally, run `pnpm audit --audit-level=high` from the repository root. This
optional check fails on high or critical findings.

## Path filters at a glance

Path-filtered workflows only run on pushes and pull requests when matching files change (all of them
also support manual `workflow_dispatch` on demand):

- **`docs-check.yml`**: `site/**`, `docs/**`, `packages/docs-public/**`, `lore.config.json`,
  `lore.public.config.json`, `scripts/docs/**`, `src/core/documents/audit.ts`,
  `src/cli/docsCheck.ts`, `src/cli/policy.ts`, `package.json`, `pnpm-lock.yaml`, `.node-version`,
  `.github/workflows/docs-check.yml`.
- **`container-smoke.yml`**: `Dockerfile`, `.dockerignore`, `.node-version`, `scripts/container/**`,
  `.github/workflows/container-smoke.yml`.
- **`tui.yml`**: `packages/lore-tui/**`, `src/core/**`, `src/diagnostics/**`, `src/mcp/**`,
  `src/skills/**`, `src/cli/tui*.ts`, `src/cli/skillProgress.ts`, `src/cli/policy.ts`,
  `src/cli/docsCheck.ts`, `src/cli/documents.ts`, `src/cli/documentArguments.ts`,
  `src/cli/output.ts`, `src/cli/status.ts`, `src/cli/doctor.ts`, `.github/workflows/tui.yml`.

## How workflows connect and trigger each other

Every Release dry run checks docs, both Docker platforms and npm in parallel. A real run calls docs
and, when selected, Docker and npm after creating the GitHub Release. Release holds the
`github-pages` concurrency lock through completion. Standalone docs runs take the same lock; nested
calls use a run-specific group. Docker and npm each serialize their own publications.

```text
PR or push to main (human / merge)
  ├── always ────────────► test.yml (static ──► test [linux, macos])
  ├── always ────────────► hygiene.yml (hygiene; commits on PR only)
  ├── docs/site paths ───► docs-check.yml (policy check + docs check + docs:build + docs:smoke)
  ├── container paths ───► container-smoke.yml (node-parity + build + smoke)
  └── TUI/MCP/skill ─────► tui.yml (gofmt + go test + 4-arch smoke build)

Manual workflow_dispatch
  ├── release.yml (dry_run=true, any branch)
  │     └── Verify release candidate
  │           ├── Dry run Cloudflare docs → assemble → smoke every mount → check Worker assets
  │           ├── Dry run Docker image → build and smoke AMD64 and ARM64
  │           └── Verify npm candidate → registry check and native Intel macOS smoke test
  │         All pass → Confirm verified dry run → summary (code on main only)
  │
  ├── release.yml (dry_run=false, main only)
  │     └── Verify release candidate
  │           └── Verify npm candidate → check confirmation → Publish GitHub Release
  │                 ├── Publish Cloudflare docs → verify and assemble → deploy → verify live
  │                 ├── Publish Docker image (publish_docker=true) → verify → smoke → push
  │                 └── Trigger npm from the published tag → stage or publish verified tarball
  │
  ├── publish-docker.yml (dry_run=true on any branch; dry_run=false on main)
  │     └── resolve commit → smoke both platforms → (live only) GHCR + SBOM + provenance
  │
  └── pages.yml (main only, tag required)
        └── verify and assemble ──► (live only) deploy → verify live
```

### Trigger matrix

| Source event or workflow                                   | Automatically triggers                                                          | Does **not** trigger                                 |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Pull request opened or updated                             | `test.yml`, `hygiene.yml` (`hygiene` + `commits`), plus matching path workflows | Release, docs deployment, Docker and npm publication |
| Push / merge to `main` by a developer                      | `test.yml`, `hygiene.yml` (`hygiene` only), plus matching path workflows        | Release, docs deployment, Docker and npm publication |
| `release.yml` (`dry_run: true`)                            | Docs and Docker dry runs plus native npm verification                           | Deployment, registry login and publication           |
| `release.yml` (`dry_run: false`, uses `GITHUB_TOKEN`)      | `pages.yml` and optionally `publish-docker.yml` and `publish-npm.yml`           | All five automated verification workflows            |
| GitHub Release published directly by a maintainer (UI/API) | Nothing                                                                         | All workflows                                        |
| `publish-docker.yml` (manual or reusable)                  | Nothing                                                                         | All other workflows                                  |
| `publish-npm.yml` (tag dispatch from Release or retry)     | Nothing                                                                         | All other workflows                                  |
| `pages.yml` (manual dispatch on `main`)                    | Internal verification and optional deployment jobs only                         | All other workflows                                  |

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
  dispatch SHA, previous version and bumped manifests for the docs, Docker and npm runners.
- [`scripts/release/dry-run-code.ts`](../../scripts/release/dry-run-code.ts): Requires matching
  verification results before showing the code. Matches the release to the `main` commit, increment,
  proposed version, resolved npm method and tarball integrity from the dry run.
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

**From `0.0.0`, select `AUTO` and expect `v0.1.1`.** The
[candidate script](../../scripts/release/dry-run-candidate.ts) supplies that exact version to
Commitizen for both runs. Other increments fail at the baseline. The withdrawn `0.1.0` is reserved
on npm. Check the [withdrawal prerequisites](#after-an-npm-withdrawal) before publishing. After
`0.1.1`, `AUTO` resumes Conventional Commit inference and explicit increments are available again.

1. **Prepare `main`:** Review CLI and MCP examples and replace **Unreleased** labels for behavior
   shipping in this release. Confirm the
   [Cloudflare origin](cloudflare.md#prerequisites-and-repository-setup) before the first dry run.
2. **Dry run on `main`:** Open **Actions → Release → Run workflow**, select `main` and keep **Dry
   run** checked. Choose **Version increment**. Check
   [Publish npm package](#publish-the-npm-package) now if you want npm delivery. Leave **Dry-run
   confirmation code** blank. Both Docker platforms and the npm package are tested regardless of the
   publication checkboxes. Review the changelog in **Verify release candidate → Prepare bumped
   candidate in the runner**. After all checks pass, review **Settings for your release** in the
   summary and copy the 16-character code below it. The **Dry-run confirmation code** notice and
   `dry_run_code=` in the **Confirm verified dry run** job log show the same code. Only `main`
   produces a code.
3. **Publish from `main`:** Complete the
   [Cloudflare prerequisites](cloudflare.md#prerequisites-and-repository-setup). Start a fresh
   **Release** run at the same commit using these settings:

| Field                     | Release setting                                                                        |
| ------------------------- | -------------------------------------------------------------------------------------- |
| Dry run                   | Uncheck to publish.                                                                    |
| Version increment         | Match the dry run. Keep `AUTO` if you used `AUTO`, even if it selected a minor bump.   |
| Publish npm package       | Match the dry run. To switch from off to on, first run a new dry run with npm checked. |
| Publish Docker image      | Check to publish to GHCR. This choice can change without a new code.                   |
| Dry-run confirmation code | Paste the code from step 2.                                                            |

If confirmation fails, compare the current settings in the error with the successful `main` summary.
Check that you copied the full code. Repeat the dry run if the commit, increment, proposed version,
npm checkbox, detected method or package integrity changed.

The run name shows the request, for example `Release · MINOR · main · npm on`. Review the detected
method in **Confirm verified dry run**. The code catches accidental changes between dispatches. It
is reproducible and does not prove that a previous run succeeded. Review the successful run before
publishing.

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
- **Verify npm candidate on Intel macOS** runs a frozen install and `pnpm check`, restores the
  bumped manifests, checks the public registry on every dry run and whenever npm delivery is
  requested, and runs the
  [native installation checks](../plans/npm-distribution.md#3-verify-the-installed-artifact).
- **Confirm verified dry run** checks that all builds verified the same candidate. It lists the
  proposed version, commit and checks in one summary. Release dry runs skip Docker's per-build
  summaries and `.dockerbuild` uploads. If a check fails, inspect that job before repeating the dry
  run.

GitHub validates the permissions of reusable workflows even for skipped jobs. The calls allow the
scopes required by the live jobs, but every runner used in a dry run has only `contents: read`. Dry
runs skip the release, docs upload and deployment, GHCR login and image push.

For a real release, verification commits the bump locally, builds the documentation archive and
checks the complete site before uploading a recovery artifact containing a one-commit Git bundle,
the tag annotation, release notes and documentation archive. A separate job output pins those files
and the docs inputs by digest. The Intel runner repeats native verification and checks the code
against the new tarball before any push. Selected npm releases retain the confirmed tarball for
seven days.

**Publish GitHub Release** checks the digest and release inputs on a fresh runner before importing
the commit. It verifies that the commit directly follows the dispatched revision and changes only
the version manifests and changelog. It pushes the tested commit and annotated tag atomically, then
creates the GitHub Release with just the documentation archive as its asset.

**Publish Cloudflare docs** and the optional Docker and npm jobs depend on successful GitHub Release
creation. Check each result independently, even when the overall run fails. Keep the release and its
archive. Retry only the failed delivery: [docs](cloudflare.md#retry-a-pending-release) or
[Docker](#publish-a-docker-image) from `main` with the published tag, or
[npm](#verify-or-recover-a-delivery) from the protected tag itself.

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

In **Actions → Release**, check **Publish npm package** for both the dry run and the fresh live run.
Release builds `@staleco/lore` for Intel macOS and detects the delivery method. You do not need a
local tarball. Automation invoking `release.yml` must now send a Boolean `publish_npm` instead of
`disabled`, `bootstrap` or `publish`.

| Publish npm package                | Detected method | After the GitHub Release succeeds                    |
| ---------------------------------- | --------------- | ---------------------------------------------------- |
| Unchecked (default)                | `disabled`      | Skip npm delivery                                    |
| Checked, registry returns HTTP 404 | `bootstrap`     | Stage the first version for approval on npm with 2FA |
| Checked, newer version eligible    | `publish`       | Publish through OIDC and verify the public version   |

Every dry run checks the public registry without credentials and tests the package. It cannot verify
write access. A pending first stage, duplicate version, unsafe version ordering or registry error
stops the check. If the summary unexpectedly reports `bootstrap` for a published package, check the
registry before continuing.

The live run resolves the method again when npm delivery is requested. A different method
invalidates the code before Release pushes the tag. Review the registry and start a fresh dry run.
After tagging, delivery and retries must use the confirmed method. If it is no longer eligible,
follow [delivery recovery](#verify-or-recover-a-delivery).

To include a destination for [opt-out analytics](../decisions/0028-product-telemetry.md), set the
Actions repository variable `POSTHOG_PROJECT_TOKEN` to the US project's public `phc_` token before
the dry run. Never use a personal API key. Only the npm packaging step receives the variable, and
anyone can read the token in the resulting `package.json`. Installed commands use it by default. The
smoke runner sets `POSTHOG_TELEMETRY=0` to exclude its own activity.

An unset or empty variable produces a package without a token. A malformed nonempty value stops the
npm check, even in `disabled` mode. Adding, changing or removing the token changes the tarball
integrity, so run a fresh dry run before releasing.

#### After an npm withdrawal

The `v0.1.0` GitHub Release and tag were withdrawn before a documentation snapshot went live. The
maintainer reported deleting the npm package. Under
[npm's unpublish policy](https://docs.npmjs.com/policies/unpublish/), a published name and version
pair cannot be reused. Removing the entire package also blocks republication for 24 hours.

Before a live replacement release:

1. Confirm the deletion time, elapsed waiting period, scope access and any pending npm stages.
   Verify npm can register the name again through staging, including its `0.0.0-stage` placeholder.
   A public 404 selects `bootstrap` but cannot establish permission to recreate the package.
2. Check the [tag ruleset and npm environment](#first-time-setup), the
   [first documentation publication](cloudflare.md#prerequisites-and-repository-setup) and the
   withdrawn GHCR image and aliases. Confirm image visibility and write access separately.
3. Review a fresh `main` dry run with npm checked. Confirm the expected version and method. If the
   listing, credentials or staging eligibility are uncertain, stop before publishing. Never force a
   method or use the previous run's artifact or confirmation code for a new release.

#### First-time setup

1. Confirm npm scope ownership, package availability, write access and account 2FA. The source
   repository must be public for npm provenance. Apply an active GitHub tag ruleset to `v*` that
   allows Release to create tags and prevents unauthorized changes (protecting `main` against
   deletion and force pushes is also recommended, though currently deferred on this repository).
   Separately, allow release tags (`v*`) in the `npm` environment's deployment rules. The
   environment filter alone does not protect a tag. A solo maintainer can leave required reviewers
   and self-review prevention disabled.
2. For a new package, [run Release](#cut-a-release) with **Publish npm package** and **Dry run**
   checked. Confirm the summary says `bootstrap`. Before the authorized live run, create a
   short-lived granular npm token with package read/write access limited to the `@staleco` scope and
   **Bypass 2FA** off. Store it only as the GitHub `npm` environment secret `NPM_BOOTSTRAP_TOKEN`.
   Only the staging step uses it.
3. Start a fresh Release run with **Publish npm package** checked, **Dry run** unchecked and the
   confirmation code from step 2. The
   [npm staging operation](https://docs.npmjs.com/cli/v11/commands/npm-stage/) creates a public
   `0.0.0-stage` placeholder. Success means the real version is **pending approval**. In npm's
   **Staged Packages**, review the package, version, contents and digest against the Release
   summary. Approve the matching version with 2FA. Verify `latest`, integrity and provenance on npm.
   Revoke the temporary token and remove the environment secret.
4. When ready for the next release, configure an
   [npm trusted publisher](https://docs.npmjs.com/trusted-publishers/) for GitHub Actions: owner
   `staleco`, repository `lore`, workflow `publish-npm.yml`, environment `npm`. Allow direct
   `npm publish`. Complete the first trusted publish within two days of configuration. Check
   **Publish npm package** for both runs and confirm the dry run reports `publish`. This method
   needs no npm token.

#### Verify or recover a delivery

Release dispatches **Publish npm package** on the newly published tag and waits for its result. This
gives provenance the release commit rather than its parent. Only the dispatch job needs
`actions: write`. The npm workflow verifies the annotated tag, GitHub Release and original `main`
run, downloads the exact confirmed tarball and checks its SHA-512 digest and the registry again.
Only the delivery job has `id-token: write`. For `publish`, check the public version, `latest` and
integrity in the linked run summary and inspect provenance on npm.

If delivery fails, check npm and pending stages first. Never repeat a successful stage or publish.
If neither occurred, fix the failure and dispatch **Publish npm package** within seven days. Under
**Use workflow from**, select **Tags** and the exact published tag, not `main`. If the tag is
unprotected, verify that the `release-tags` ruleset is active and matches `v*` without an exclusion
for this tag. The `npm` environment must also allow the tag.

Use the original **Release** run ID, mode and full `sha512-…` integrity from its summary. Use a
fresh dispatch, not **Re-run jobs**. Changing the mode or digest cannot select the artifact. Stop if
the artifact expired. Never repeat the version bump to retry delivery. See
[rollback](../plans/npm-distribution.md#4-publish-and-recover) for restoring an earlier
installation.

### Branch protection status checks

If `main` enforces required GitHub status checks, require only unconditional jobs so path-filtered
workflows do not block unrelated PRs:

- `static` (`Test & Static Checks`)
- `test (ubuntu-latest)` and `test (macos-latest)` (`Test & Static Checks`)
- `hygiene` and `commits` (`Repo Hygiene & PR Commits`)

Path-filtered workflows (`docs`, `smoke`, `test-and-cross-compile`) are skipped when their paths are
untouched and should not be marked as globally required checks.

## Related references

- [Contributing guide](../../CONTRIBUTING.md)
- [Publish with Cloudflare Workers Static Assets](cloudflare.md)
- [ADR 0007: Independent versioning and local distribution](../decisions/0007-releases.md)
- [ADR 0013: Container distribution](../decisions/0013-container-distribution.md)
