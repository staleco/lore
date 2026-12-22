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
preview at `next/`. The [release workflow](github-workflows.md#cut-a-release) builds each published
snapshot from the bumped commit. A manual Pages dispatch builds from `main` only for a requested
preview refresh. Each build includes:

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
6. Protect `main` and release tags against deletion and force pushes. Restrict tag creation to the
   reviewed release process. The tag protects the tested commit and digests. Keep the Pages origin
   under the same control: it supplies the live index and any retained preview.
7. Keep `LORE_DOCS_READY` unset until the [recovery exercise](#recovery-exercise) and rollout checks
   are reviewed. Setting this repository variable to `true` enables real releases and Pages
   dispatches. Review the site before approving a release or a standalone deployment.

Start with a [Release dry run](github-workflows.md#cut-a-release). Leave the existing unversioned
Lore site online. For the first release, the pre-bump version must be `0.0.0`, the repository must
have no stable tags and `versions.json` must return HTTP 404. The root can return HTTP 404 or serve
the [original Lore homepage](../decisions/0024-unversioned-pages.md) at the configured base.

Pages can then publish or retry the sole stable tag. The first deployment replaces the unversioned
site. If the root is unexpected or already shows versioned docs, check `LORE_DOCS_URL` and
[recover missing history](#retry-a-pending-release) before retrying. A base change after publication
requires a migration.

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

A [Release dry run](github-workflows.md#cut-a-release) calls Pages on the selected branch in
parallel with Docker. Pages checks out the dispatch commit, reproduces the proposed manifest
versions and builds the unpublished snapshot. It assembles that archive with all retained releases
and the published preview, then checks the root and every mount without uploading or deploying.

A real release repeats this check on the bumped commit before pushing the tag. The pre-bump version
must match the latest live version. If a stable tag is missing from the index,
[retry Pages for that tag](#retry-a-pending-release) before cutting another release. Release calls
Pages with the verified tag, base and index digest after creating the GitHub Release.

For a manual check, retry or preview:

1. Open **Actions → Publish Lore docs → Run workflow** on `main`. Enter the exact `tag` of a
   published stable GitHub Release and the configured `base`.
2. Keep `dry_run: true`. Set `refresh_preview: true` only to build a reviewed `main` revision for
   `next/`. Otherwise retain the previous preview, if any. Review the checked routes, commit,
   version and base. A dry run uploads nothing and cannot change state.
3. After explicit approval, confirm `main` still points at the reviewed revision and use the same
   inputs with `dry_run: false`. Check the workflow and the resulting permanent URL. Verify deep
   links, version switching, source links and assets against the deployed site.

`package` uses read-only repository access. For every stable tag it checks the annotated target,
root and site manifests, and the GitHub Release asset against the archive and inventory digests. The
result must preserve every release in `versions.json`. Only the requested tag can be added. To
retain `next/`, the runner reads `next/paths.json`, fetches those public files and checks the
rebuilt inventory against the live index. The runner sends no GitHub credentials to the site.

Automatic publication must reproduce the pre-release index with the new release as latest. After
smoke-testing the root and every mount, only live runs upload the Pages artifact. Only `deploy` gets
Pages and OIDC write access. `verify-live` checks the served index, root and requested release
homepage against the verified digests, retrying briefly for cache propagation. Release and manual
Pages runs share the `github-pages` concurrency group.

### Recovery exercise

Before enabling live runs, use synthetic data to exercise a rejected candidate, a missing archive,
an interrupted deployment and a successful retry. The
[publication tests](../../tests/ci/docs-publication.test.ts) simulate these failures in disposable
trees. Verify both deployment bases, historical URLs and the selector in a browser. Rehearse the
workflow with isolated test resources under separate authorization before enabling production.
Record the tested revision, artifact digests, prior index and resulting index. Confirm that failed
validation leaves the previous index intact and that a retry needs no new release.

### Retry a pending release

1. Check the Pages deployment result, configured URL, access and caches. A failed live check can
   mean the new site is already visible. Compare `versions.json` with the release tags.
2. Start a fresh **Publish Lore docs** dispatch on `main` with the same tag and base. Keep
   `refresh_preview: false` and run a dry run first. After review, repeat with `dry_run: false`. The
   workflow uses the original release archives and whatever preview is currently live. If an
   intended preview never reached Pages, review and publish it separately.
3. If history is missing or corrupt, stop. Recover original release assets against the tag digests
   and restore the verified site from trusted storage as needed. Never rebuild a release from `main`
   or delete tags to make the inventory match. If the original bytes are unavailable, leave the last
   successful site in place.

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
| Stable tags and live docs disagree      | A release has not reached Pages or the live index is incomplete.       | Check the site URL and retry the missing release before cutting another one.     |
| `deploy` job fails with Pages/env error | Pages source is not **GitHub Actions**, or `github-pages` rejects ref. | Set **Settings → Pages → Source** to **GitHub Actions** and allow `main` in env. |
