# Publish the docs site with GitHub Pages

Lore's documentation site lives in [`site/`](../../site/README.md) (`@staleco/lore-site`, built with
Astro under [ADR 0015](../decisions/0015-astro-docs-site.md)) and is published manually through
[`.github/workflows/pages.yml`](../../.github/workflows/pages.yml). Publication never runs
automatically on push or merge, and requires separate approval before exposing the site. See the
[GitHub Actions workflows guide](github-workflows.md) for how `docs-check.yml` and `pages.yml`
relate to the rest of CI and release automation.

## What gets published

The Pages workflow builds `site/dist/` from:

- Five flagship Astro pages (`index`, `getting-started`, `cli`, `mcp`, `clients`) matching Lore's
  Illuminated Twilight Figma design system.
- An explicit allowlist of Markdown content loaded from `docs/` via
  [`site/src/content.config.ts`](../../site/src/content.config.ts) (`README.md` plus
  `architecture/`, `decisions/`, `engineering/`, `guides/`, `plans/` and `reference/`).
- Static assets under `site/public/` (such as [`site/public/site.js`](../../site/public/site.js)).

Before uploading the artifact, the workflow checks that `site/dist/` exists, is not a symlink, and
contains zero symlinks, then writes `.nojekyll` so GitHub Pages serves Astro's output as-is without
Jekyll processing.

## Prerequisites and repository setup

Complete these one-time checks in GitHub before the first publish:

1. Confirm you have explicit authorization to publish and verify your repository plan supports
   GitHub Pages.
2. Check the Pages visibility setting carefully—even a private repository can publish a public Pages
   site depending on organization settings.
3. Open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**.
4. Confirm the `github-pages` environment allows deployments from `main` (under **Settings →
   Environments → github-pages**).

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

Once the updated site and [`.github/workflows/pages.yml`](../../.github/workflows/pages.yml) are on
`main`:

1. Open **Actions → Publish Lore docs** in GitHub.
2. Select **Run workflow**, ensure **Use workflow from** is set to `main`, confirm the `base` input
   (`/lore` for GitHub Project Pages, or `/` for a custom domain), and start the run.
3. Wait for both jobs to succeed:
   - `package` checks out `main`, installs pinned workspace dependencies, builds `site/dist/`, runs
     [`scripts/docs/smoke-site.ts`](../../scripts/docs/smoke-site.ts) against `site/dist/` for the
     chosen `base` path and writes its Markdown report to the job summary, verifies no symlinks
     exist, writes `.nojekyll`, and uploads the Pages artifact with read-only repository
     permissions.
   - `deploy` publishes that artifact to the `github-pages` environment (`pages: write` and
     `id-token: write`) and reports the live URL in the job summary.

Concurrent runs share the `github-pages` concurrency group without cancelling an in-flight
deployment.

## Add or remove site files

- **Adding a Markdown doc:** Place it in an allowlisted `docs/` category (`architecture/`,
  `decisions/`, `engineering/`, `guides/`, `plans/` or `reference/`). Astro picks it up
  automatically on build and adds it to `/docs/`.
- **Adding a new `docs/` category:** Update the explicit `pattern` allowlist in
  [`site/src/content.config.ts`](../../site/src/content.config.ts) and `ALLOWED_DOC_CATEGORIES` in
  [`site/src/lib/docs.ts`](../../site/src/lib/docs.ts).
- **Adding static assets:** Place reviewed public files under `site/public/` (never symlinks).
- **Custom domain:** Configure the custom domain in **Settings → Pages** and pass `base: /` when
  dispatching **Publish Lore docs**.

## Troubleshooting

| Symptom                                     | Cause                                                                  | Fix                                                                              |
| ------------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `package` job is skipped                    | Workflow was dispatched from a branch other than `main`.               | Re-run **Publish Lore docs** with branch set to `main`.                          |
| Links 404 on GitHub Project Pages           | Site was built with `base: /` instead of `/lore`.                      | Re-run **Publish Lore docs** with `base` set to `/lore`.                         |
| `Smoke-test built docs site` fails          | Broken link, asset, anchor, subpath, DOM hook, symlink or leaked path. | Check the job summary and reproduce with `smoke-site.ts --dist site/dist`.       |
| `Unexpected symlink found inside site/dist` | A symlink was added under `site/public/` or `site/src/`.               | Replace the symlink with a regular file committed under `site/`.                 |
| `deploy` job fails with Pages/env error     | Pages source is not **GitHub Actions**, or `github-pages` rejects ref. | Set **Settings → Pages → Source** to **GitHub Actions** and allow `main` in env. |
