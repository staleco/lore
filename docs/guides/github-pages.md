# Publish the docs site with GitHub Pages

Lore's static documentation site lives in [`site/`](../../site/index.html) and is published manually
through [`.github/workflows/pages.yml`](../../.github/workflows/pages.yml). Publication never runs
automatically on push or merge, and requires separate approval before exposing the site.

## What gets published

The Pages workflow stages a clean artifact containing `.nojekyll` and an explicit allowlist of seven
files from `site/`:

- [`site/index.html`](../../site/index.html)
- [`site/getting-started.html`](../../site/getting-started.html)
- [`site/cli.html`](../../site/cli.html)
- [`site/mcp.html`](../../site/mcp.html)
- [`site/clients.html`](../../site/clients.html)
- [`site/styles.css`](../../site/styles.css)
- [`site/site.js`](../../site/site.js)

The workflow checks that `site/` and each allowlisted entry are regular files (never symlinks) and
fails if any unlisted file exists under `site/`. That boundary guarantees only reviewed public
assets are published and prevents accidental exposure of `docs/`, local configuration or untracked
files. Adding `.nojekyll` tells GitHub Pages to serve the files as-is without Jekyll processing.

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

Every page in `site/` works offline by opening [`site/index.html`](../../site/index.html) directly
in a browser (system font fallbacks are built in; web fonts load when online).

Before merging site edits to `main`:

1. Keep commands, tool counts and examples aligned with the [CLI reference](../reference/cli.md),
   [MCP contract](../reference/mcp-compatibility.md),
   [client compatibility](../reference/client-compatibility.md) and
   [example policy](../architecture/configuration.md#example-policy).
2. Review all HTML, CSS and JavaScript as public content—never include private paths, internal
   excerpts or developer registrations.
3. Run the local Biome checks from the repository root:

```sh
pnpm format:check
pnpm lint
```

Biome formats and lints `site/*.html`, `site/styles.css` and `site/site.js` alongside the rest of
the repository.

## Publish from GitHub Actions

Once the updated site and [`.github/workflows/pages.yml`](../../.github/workflows/pages.yml) are on
`main`:

1. Open **Actions → Publish Lore docs** in GitHub.
2. Select **Run workflow**, ensure **Use workflow from** is set to `main`, and start the run.
3. Wait for both jobs to succeed:
   - `package` checks out `main`, verifies the allowlist and symlink rules, writes `.nojekyll`, and
     uploads the Pages artifact with read-only repository permissions.
   - `deploy` publishes that artifact to the `github-pages` environment (`pages: write` and
     `id-token: write`) and reports the live URL in the job summary.

Concurrent runs share the `github-pages` concurrency group without cancelling an in-flight
deployment.

## Add or remove site files

Because the workflow rejects unlisted entries and missing allowlist targets, update both `site/` and
the `allowlist` array in [`.github/workflows/pages.yml`](../../.github/workflows/pages.yml) in the
same change:

- **Adding a file or asset:** Place it under `site/`, add its exact relative path (for example,
  `site/architecture.html`) to `allowlist` in `pages.yml`, and update the page summary in
  [docs/README.md](../README.md#maintaining-these-docs) if the page count changes.
- **Removing a file:** Delete it from `site/` and remove its entry from `allowlist`.
- **Custom domain:** Configure the custom domain in **Settings → Pages**. Do not commit a
  `site/CNAME` file unless you also add `site/CNAME` to `allowlist` in `pages.yml`—with **Source:
  GitHub Actions**, GitHub manages the custom domain setting without requiring a checked-in `CNAME`
  file.

## Troubleshooting

| Symptom                                                  | Cause                                                                  | Fix                                                                                         |
| -------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `package` job is skipped                                 | Workflow was dispatched from a branch other than `main`.               | Re-run **Publish Lore docs** with branch set to `main`.                                     |
| `Unlisted entry in site/: ...`                           | A file under `site/` (such as a new asset or `.DS_Store`) is unlisted. | Remove the stray file or add the intended file to `allowlist` in `pages.yml`.               |
| `Select the public files` fails on `test -f`/`test ! -L` | An allowlisted file is missing, or `site/` contains a symlink.         | Restore the file or replace the symlink with a regular file committed under `site/`.        |
| `deploy` job fails with Pages or environment error       | Pages source is not **GitHub Actions**, or `github-pages` rejects ref. | Set **Settings → Pages → Source** to **GitHub Actions** and allow `main` in `github-pages`. |
