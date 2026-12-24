# Publish the docs site with Cloudflare Workers Static Assets

The `lore-docs` Worker at `lore.staleco.com` served a placeholder after the `v0.1.0` withdrawal.
**The first versioned deployment and live verification are pending.** Follow the
[cutover checks](../plans/versioned-documentation.md#6-move-the-public-site-to-cloudflare) for
`v0.1.1`. Keep the existing GitHub Pages site available until verification passes.

Lore's documentation site lives in [`site/`](../../site/README.md) (`@staleco/lore-site`, built with
Astro under [ADR 0015](../decisions/0015-astro-docs-site.md)) and is published through
[`.github/workflows/pages.yml`](../../.github/workflows/pages.yml). Approving a real **Release**
also approves deployment of that release's documentation. Ordinary pushes and merges do not deploy.
Use **Publish Lore docs** directly for verification, recovery or a reviewed preview. See the
[GitHub Actions workflows guide](github-workflows.md) for how `docs-check.yml` and `pages.yml`
relate to the rest of CI and release automation.

## What gets published

Under [ADR 0021](../decisions/0021-versioned-documentation.md), the Worker serves the newest
published stable release at the site root, permanent snapshots at `vX.Y.Z/` and an optional
**Unreleased** preview at `next/`. The [release workflow](github-workflows.md#cut-a-release) builds
each published snapshot from the bumped commit. A manual docs dispatch builds from `main` only for a
requested preview refresh. Each build includes:

- Five flagship Astro pages (`index`, `getting-started`, `cli`, `mcp`, `clients`) matching Lore's
  Illuminated Twilight Figma design system.
- An explicit allowlist of public Markdown loaded from `packages/docs-public/` via
  [`site/src/content.config.ts`](../../site/src/content.config.ts) (`README.md` plus
  `architecture/`, `guides/` and `reference/`). Developer material under `docs/` is not published;
  see [Maintaining the split](../README.md#maintaining-the-split).
- Static assets under `site/public/` (such as [`site/public/site.js`](../../site/public/site.js)).

The [assembler](../../site/README.md#retain-and-assemble-local-snapshots) rejects links and
unexpected files. Cloudflare receives `versions.json`, each version's site and HTML aliases for the
default release. Never deploy the checkout, a single `site/dist/` build or release archives.

## Prerequisites and repository setup

These external changes require separate authorization. Coordinate setup before dispatching Release:

1. Check stable tags, release assets and the prior site's `versions.json`. If any version was
   published under `/lore/`, stop and plan a migration that preserves its bytes and URLs. Protect
   release tags (`v*`) against deletion, updates and force pushes, and restrict tag creation to
   Release (`main` branch protection is also recommended, though currently deferred on this
   repository).
2. In the intended Cloudflare account, verify or provision `lore-docs` with `lore.staleco.com` as
   its **Custom Domain**. Review existing DNS, wildcard and redirect rules first. Let Cloudflare
   manage the exact DNS record and TLS certificate. Start with a static directory containing only a
   harmless text file, so `/` and `/versions.json` both return HTTP 404. Leave Git integration off.
   The [Worker configuration](../../cloudflare.config.ts) declares the same domain, disables
   `workers.dev` and preview URLs, and serves directory indexes with trailing slashes.
3. Verify public HTTPS from outside the account. Require genuine 404s, no parking redirect, access
   challenge, SPA fallback, HTML injection or content rewriting. Keep the origin under release
   control: it supplies the live index and retained preview. Confirm the
   [asset budgets](../plans/versioned-documentation.md#limits-and-recovery) fit the account.
4. In GitHub **Settings → Environments**, check `cloudflare-docs`. Limiting deployments to `main`
   and configuring required reviewers are recommended (currently left unconfigured for solo
   maintenance). Store `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` as environment secrets.
   Scope the token to the target account for Workers Scripts editing and the `staleco.com` zone for
   the custom domain (zone read and Workers Routes editing). Confirm permissions against the
   configured domain before release. Do not use a global API key.
5. Set the **repository variable** `LORE_DOCS_URL` to exactly `https://lore.staleco.com/docs`
   without a trailing slash. Cloudflare redirects `/docs` to Astro's `/docs/` directory. The live
   check reads that directory directly. Release, Docker and npm use `/` as the snapshot base, so
   `/versions.json`, `/vX.Y.Z/` and `/next/` stay at the site root.

Start with a [Release dry run](github-workflows.md#cut-a-release). For the first release, the
pre-bump version must be `0.0.0`, the repository must have no stable tags and `versions.json` must
return HTTP 404. The root can return HTTP 404 or serve the
[original Lore homepage](../decisions/0024-unversioned-pages.md) at the configured base.

The workflow can then publish or retry the sole stable tag. If the root is unexpected or already
shows versioned docs, check `LORE_DOCS_URL` and [recover missing history](#retry-a-pending-release)
before retrying. A base change after publication requires a migration.

## Preview and check locally

Run the Astro dev server or preview a production static build from the repository root:

```sh
pnpm run docs:dev
pnpm run docs:build
pnpm run docs:preview
```

To test the production parent path locally, check the built output:

```sh
ASTRO_BASE=/ pnpm run docs:build
node scripts/docs/smoke-site.ts --dist site/dist --base /
```

After a deployment, run the same verifier against the live URL (add `--format markdown --git-hints`
to generate a copyable regression report on failure):

```sh
node scripts/docs/smoke-site.ts --url https://lore.staleco.com/ --format markdown
```

Before merging site edits to `main`:

1. Keep commands, tool counts and examples aligned with the
   [CLI reference](../../packages/docs-public/reference/cli.md),
   [MCP contract](../../packages/docs-public/reference/mcp-compatibility.md),
   [client compatibility](../../packages/docs-public/reference/client-compatibility.md) and
   [example policy](../../packages/docs-public/architecture/configuration.md#example-policy).
2. Review all site templates, CSS, scripts and `packages/docs-public/` Markdown as public
   content—never include private paths, internal excerpts or developer registrations.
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

A [Release dry run](github-workflows.md#cut-a-release) calls **Publish Lore docs** on the selected
branch in parallel with Docker. The docs job checks out the dispatch commit, reproduces the proposed
manifest versions and builds the unpublished snapshot. It assembles that archive with all retained
releases and the published preview, then checks the root and every mount without uploading or
deploying.

A real release repeats this check on the bumped commit before pushing the tag. The pre-bump version
must match the latest live version. If a stable tag is missing from the index,
[retry that tag](#retry-a-pending-release) before cutting another release. Release calls **Publish
Lore docs** with the verified tag, base and index digest after creating the GitHub Release.

For a manual check, retry or preview:

1. Open **Actions → Publish Lore docs → Run workflow** on `main`. Enter the exact `tag` of a
   published stable GitHub Release. The deployment base is fixed at `/`.
2. Keep `dry_run: true`. Set `refresh_preview: true` only to build a reviewed `main` revision for
   `next/`. Otherwise retain the previous preview, if any. Review the checked routes, commit,
   version and base. A dry run uploads nothing and cannot change state.
3. After explicit approval, confirm `main` still points at the reviewed revision and use the same
   inputs with `dry_run: false`. Check the workflow and the resulting permanent URL. Verify deep
   links, version switching, source links and assets against the deployed site.

For live publication, [Release](../../.github/workflows/release.yml) passes only
`CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` by name to the reusable docs workflow. The
`deploy` job selects `cloudflare-docs` for both automatic and manual publication. Keep both secrets
in that environment. The withdrawn release failed at deployment. The forwarding change still needs
an automatic live run to confirm it works. Dry runs omit credentials and cannot verify availability.

`package` uses read-only repository access. For every stable tag it checks the annotated target,
root and site manifests, and the GitHub Release asset against the archive and inventory digests. The
result must preserve every release in `versions.json`. Only the requested tag can be added. To
retain `next/`, the runner reads `next/paths.json`, fetches those public files and checks the
rebuilt inventory against the live index. The runner sends no GitHub credentials to the site.

Automatic publication must reproduce the pre-release index with the new release as latest. After
smoke-testing every mount, the
[preparation action](../../.github/actions/prepare-docs-deployment/action.yml) runs
`cf deploy <assembled-directory> --dry-run` without credentials and compares the Worker assets byte
for byte with the assembly. This also runs before tagging. Only live runs upload the assembled site
as a seven-day Actions artifact. `deploy` downloads that artifact by ID, checks its digest and
repeats preparation. Only `cf deploy --prebuilt` receives the Cloudflare secrets.

`verify-live` compares the served index, root, library and requested release homepage with the
verified digests and checks that developer routes return 404. It retries briefly for cache
propagation. Release and manual docs runs share the existing `github-pages` concurrency group.

### Retry a pending release

1. Check the Worker deployment result, configured URL, access and caches. A failed live check can
   mean the new site is already visible. Compare `versions.json` with the release tags. Keep the
   published GitHub Release, annotated tag and original archive. Do not repeat npm or Docker
   delivery to repair a documentation failure.
2. Start a fresh **Publish Lore docs** dispatch on `main` with the same tag. Keep
   `refresh_preview: false` and run a dry run first. After review, repeat with `dry_run: false`. The
   workflow uses the original release archives and whatever preview is currently live. If an
   intended preview never reached Cloudflare, review and publish it separately.
3. If history is missing or corrupt, stop. Recover original release assets against the tag digests
   and restore the verified site from trusted storage as needed. Never rebuild a release from `main`
   or delete tags to make the inventory match. If the original bytes are unavailable, leave the last
   successful site in place.

Before the first versioned publication, roll back the workflow and repository URL together if
needed. After publication, restore only a verified deployment that preserves **every** published
version at the same base. A blind Worker rollback can remove a release. Keep GitHub Pages retirement
separate from recovery and review existing bookmarks before disabling it.

## Add or remove site files

- **Adding a public Markdown doc:** Place it in an allowlisted `packages/docs-public/` category
  (`architecture/`, `guides/` or `reference/`). Astro picks it up automatically on build and adds it
  to `/docs/`.
- **Adding a developer doc:** Place it under `docs/`. Link it from the
  [developer index](../README.md); it stays off the site and public links fall back to its
  repository source URL.
- **Adding a public category:** Update [the shared allowlist](../../site/src/lib/public-docs.ts),
  [category metadata](../../site/src/lib/docs.ts) and the
  [public policy](../../lore.public.config.json).
- **Adding static assets:** Place reviewed public files under `site/public/` (never symlinks).

## Troubleshooting

**Missing deployment secrets:** The deploy step lists the missing names and stops before contacting
Cloudflare. Check **Environment secrets** under `cloudflare-docs`. If a direct dispatch works but
Release fails, compare `jobs.docs.secrets` in `release.yml` with `on.workflow_call.secrets` in
`pages.yml`. Once corrected, [retry the same tag](#retry-a-pending-release).

| Symptom                            | Cause                                                                  | Fix                                                                            |
| ---------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `package` job is skipped           | Workflow was dispatched from a branch other than `main`.               | Re-run **Publish Lore docs** with branch set to `main`.                        |
| Tag or archive verification fails  | Missing proof, changed asset, wrong commit or mismatched base.         | Compare the protected tag, original asset and configured release URL.          |
| Smoke check fails                  | Broken link, asset, anchor, subpath, DOM hook, symlink or leaked path. | Reproduce with `smoke-site.ts --dist site/dist --base` and the snapshot mount. |
| Stable tags and live docs disagree | A release is pending or the live index is incomplete.                  | Check the site URL and retry the missing release before cutting another one.   |
| `deploy` job fails                 | Environment, token scope, account or custom domain mismatch.           | Check `cloudflare-docs`, the Worker and its domain before a fresh dispatch.    |
