# Publish the docs site with GitHub Pages

Lore's documentation site lives in [`site/`](../../site/README.md) (`@staleco/lore-site`, built with
Astro under [ADR 0015](../decisions/0015-astro-docs-site.md)) and is published through
[`.github/workflows/pages.yml`](../../.github/workflows/pages.yml). Approving a real **Release**
also approves deployment of that release's documentation. Ordinary pushes and merges do not deploy.
Use **Publish Lore docs** directly for verification, recovery or a reviewed preview. See the
[GitHub Actions workflows guide](github-workflows.md) for how `docs-check.yml` and `pages.yml`
relate to the rest of CI and release automation.

## What gets published

Under [ADR 0021](../decisions/0021-versioned-documentation.md), Pages serves the newest published
stable release at the site root, permanent snapshots at `vX.Y.Z/` and an optional **Unreleased**
preview at `next/`. The [release workflow](github-workflows.md#cut-a-release) builds each snapshot
from the bumped commit. Only a requested preview refresh builds from the Pages dispatch revision.
Each build includes:

- Five flagship Astro pages (`index`, `getting-started`, `cli`, `mcp`, `clients`) matching Lore's
  Illuminated Twilight Figma design system.
- An explicit allowlist of Markdown content loaded from `docs/` via
  [`site/src/content.config.ts`](../../site/src/content.config.ts) (`README.md` plus
  `architecture/`, `decisions/`, `engineering/`, `guides/`, `plans/` and `reference/`).
- Static assets under `site/public/` (such as [`site/public/site.js`](../../site/public/site.js)).

The [assembler](../../site/README.md#retain-and-assemble-local-snapshots) rejects links and
unexpected files. Pages receives one complete artifact with `.nojekyll`, `versions.json`, each
version's site and HTML aliases for the default release. Keep manifests and archives out of Pages.

## Prerequisites and repository setup

Complete these one-time checks in GitHub before the first publish:

1. Confirm you have explicit authorization to publish and verify your repository plan supports
   GitHub Pages.
2. Check the Pages visibility setting carefully—even a private repository can publish a public Pages
   site depending on organization settings.
3. Open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**.
4. Confirm the `github-pages` environment allows deployments from `main` (under **Settings →
   Environments → github-pages**).
5. Set the repository variable `LORE_DOCS_URL` before cutting releases if the default
   `https://<owner>.github.io/lore/` is incorrect. Use the canonical HTTPS URL with `/lore/` or `/`
   and no credentials, query or fragment. The release notes and snapshot use this same URL. The
   runner must be able to read it without authentication, redirects or content rewriting.
6. Protect `main`, release tags and a dedicated `docs-publication-state` branch. Restrict tag
   creation to the reviewed release process. Prevent tag changes, branch deletion and force pushes.
   Allow the authorized Actions writer to fast-forward the state branch. The annotation is trusted
   because the tag is protected; a checksum alone cannot prove who produced a release.
7. With separate authorization, provision the state branch with only `live/initial` containing the
   chosen base (`/lore` or `/`) and one newline. Use this marker **only before the first versioned
   deployment**. Release dry runs also require this branch. Never recreate it to bypass missing
   history. A base change requires a migration.
8. Keep `LORE_DOCS_READY` unset until the [recovery exercise](#recovery-exercise) and rollout checks
   are reviewed. Setting this repository variable to `true` enables real releases and Pages
   dispatches. Review the site before approving a release or a standalone deployment.

## Preview and check locally

Run the Astro dev server or preview a production static build from the repository root:

```sh
pnpm run docs:dev
pnpm run docs:build
pnpm run docs:preview
```

To test a GitHub Project Pages subpath locally, pass `ASTRO_BASE` and run the smoke check against
the built output:

```sh
ASTRO_BASE=/lore pnpm run docs:build
ASTRO_BASE=/lore pnpm run docs:preview
node scripts/docs/smoke-site.ts --dist site/dist --base /lore
```

After a deployment, run the same verifier against the live URL (add `--format markdown --git-hints`
to generate a copyable regression report on failure):

```sh
node scripts/docs/smoke-site.ts --url https://example.github.io/lore/ --format markdown
```

Before merging site edits to `main`:

1. Keep commands, tool counts and examples aligned with the [CLI reference](../reference/cli.md),
   [MCP contract](../reference/mcp-compatibility.md),
   [client compatibility](../reference/client-compatibility.md) and
   [example policy](../architecture/configuration.md#example-policy).
2. Review all site templates, CSS, scripts and allowlisted `docs/` Markdown as public content—never
   include private paths, internal excerpts or developer registrations.
3. Run the local Biome checks, boundary tests and site smoke check from the repository root (also
   enforced read-only in
   [`.github/workflows/docs-check.yml`](../../.github/workflows/docs-check.yml) on docs and site
   pushes, pull requests and manual `workflow_dispatch` without deploying):

```sh
pnpm format:check
pnpm lint
pnpm test:boundaries
pnpm run docs:build
pnpm run docs:smoke
```

## Publish from GitHub Actions

The [Release workflow](github-workflows.md#cut-a-release) first assembles the local archive with all
retained snapshots and the saved preview. It checks the root and every mount before pushing the tag.
Pending deployments or a mismatch between the last published version and the pre-bump manifest block
the release. A successful GitHub Release calls Pages with the verified tag, base and index digest.
No second dispatch is needed.

For a manual check, retry or preview:

1. Open **Actions → Publish Lore docs → Run workflow** on `main`. Enter the exact `tag` of a
   published stable GitHub Release and the configured `base`.
2. Keep `dry_run: true`. Set `refresh_preview: true` only to build a reviewed `main` revision for
   `next/`. Otherwise retain the previous preview, if any. Review the checked routes, commit,
   version and base. A dry run uploads nothing and cannot change state.
3. After explicit approval, confirm `main` still points at the reviewed revision and use the same
   inputs with `dry_run: false`. Check the workflow and the resulting permanent URL. Verify deep
   links, version switching, source links and assets against the deployed site.

`package` uses read-only repository access. It compares the annotated tag target to the tested
commit, reads both manifests at that commit and checks the GitHub Release asset against the tag's
archive and inventory digests. It restores every prior release using the protected index, verifies
the preview and smoke-tests the assembled root and each version separately. An automatic deployment
must reproduce the pre-release index and select the new release as latest. Only live runs upload the
Pages artifact and a separate short-lived checkpoint for the state writer.

`reserve` records `pending/` on the state branch before `deploy` can use the `github-pages`
environment. Only `deploy` receives Pages and OIDC write access. After deployment, `verify-live`
compares the served `versions.json`, root page and requested version's homepage with their verified
digests. It retries briefly for cache propagation. Only on success does `finalize` promote
`pending/` to `live/`. Each checkpoint contains `tag`, `versions.json` and, if present, the exact
`next.tar.gz` preview. Only the two state jobs have repository write access. They compare the
expected branch tip and use fast-forward pushes. Runs share the `github-pages` concurrency group.

### Recovery exercise

Before enabling live runs, use synthetic data to exercise a rejected candidate, a missing archive,
an interrupted deployment and a successful retry. The
[publication tests](../../tests/ci/docs-publication.test.ts) simulate these failures in disposable
trees. Verify both deployment bases, historical URLs and the selector in a browser. Rehearse the
workflow with isolated test resources under separate authorization before enabling production.
Record the tested revision, artifact digests, prior index and resulting index. Confirm that failed
validation leaves the previous index intact and that a retry needs no new release.

### Retry a pending release

- **Before reservation:** repair the reported input or recover the original verified bytes. Start a
  fresh dispatch with the same tag. Do not replace a release with a build from `main`.
- **After reservation:** check the Pages deployment result and the state branch. With `pending/`
  present, use its tag and `refresh_preview: false`. Start a **new** dispatch, dry run first. The
  workflow rejects a different tag, a refreshed preview or changed history. It reproduces the
  reserved index and preview, then retries deployment and promotion.
- **After deployment but before promotion:** the new site may already be visible. If live checks
  failed, check the configured URL, access and caches. Retry the same checkpoint. Do not publish
  another candidate or assume the previous site is still live.
- **Missing or corrupt history:** stop. Restore the exact release asset or protected checkpoint from
  trusted storage and verify the recorded digests. If the original bytes are unavailable, leave the
  last successful site in place.

## Add or remove site files

- **Adding a Markdown doc:** Place it in an allowlisted `docs/` category (`architecture/`,
  `decisions/`, `engineering/`, `guides/`, `plans/` or `reference/`). Astro picks it up
  automatically on build and adds it to `/docs/`.
- **Adding a new `docs/` category:** Update the explicit `pattern` allowlist in
  [`site/src/content.config.ts`](../../site/src/content.config.ts) and `ALLOWED_DOC_CATEGORIES` in
  [`site/src/lib/docs.ts`](../../site/src/lib/docs.ts).
- **Adding static assets:** Place reviewed public files under `site/public/` (never symlinks).
- **Custom domain:** Configure the domain, release URL and matching base before the first snapshot.

## Troubleshooting

| Symptom                                 | Cause                                                                  | Fix                                                                              |
| --------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `package` job is skipped                | Workflow was dispatched from a branch other than `main`.               | Re-run **Publish Lore docs** with branch set to `main`.                          |
| Tag or archive verification fails       | Missing proof, changed asset, wrong commit or mismatched base.         | Compare the protected tag, original asset and configured release URL.            |
| Smoke check fails                       | Broken link, asset, anchor, subpath, DOM hook, symlink or leaked path. | Reproduce with `smoke-site.ts --dist site/dist --base` and the snapshot mount.   |
| State writer fails                      | A protection rule blocked the push or the branch tip changed.          | Inspect the branch and pending checkpoint before starting another dispatch.      |
| `deploy` job fails with Pages/env error | Pages source is not **GitHub Actions**, or `github-pages` rejects ref. | Set **Settings → Pages → Source** to **GitHub Actions** and allow `main` in env. |
