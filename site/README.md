# Lore documentation site

Astro static documentation site for Lore (`@staleco/lore-site`), built in the **Illuminated
Twilight** design system and rendering the repository's public Markdown documentation from
[`packages/docs-public/`](../packages/docs-public/README.md). The
[collection](src/content.config.ts) loads the index and [public categories](src/lib/public-docs.ts)
under `/docs/`. Developer material in [`docs/`](../docs/README.md) stays in the repository.

## Commands

Run from the repository root:

```sh
pnpm run docs:dev      # Start local Astro dev server
pnpm run docs:build    # Build static output into site/dist/
pnpm run docs:preview  # Preview the built static output locally
pnpm run docs:smoke    # Run local HTTP/HTML smoke checks on site/dist/
```

Production uses `ASTRO_BASE=/`. To exercise subpath support, set `ASTRO_BASE=/example` and verify
links and assets with `node scripts/docs/smoke-site.ts --dist site/dist --base /example`. For
post-deploy checks against a live URL, pass `--url <https-url> --format markdown`.

## Documentation versions

`ASTRO_BASE` sets the parent path (default `/`). `LORE_DOCS_VERSION` selects a single build. With
`ASTRO_BASE=/`, the choices are:

| `LORE_DOCS_VERSION` | Served under | Documentation label | Repository links |
| ------------------- | ------------ | ------------------- | ---------------- |
| Unset               | `/`          | Next · Unreleased   | `main`           |
| `next`              | `/next/`     | Next · Unreleased   | `main`           |
| `v1.2.3` (example)  | `/v1.2.3/`   | v1.2.3              | `v1.2.3`         |

For example, build and check a development preview from the repository root:

```sh
ASTRO_BASE=/ LORE_DOCS_VERSION=next pnpm run docs:build
node scripts/docs/smoke-site.ts --dist site/dist --base /next
```

Use the same environment for `docs:preview` as for `docs:build`. Pass the parent path only once: the
build adds the target segment. CLI and MCP examples still report the root package version.

A release target must be an exact `vX.Y.Z` tag matching both the [root](../package.json) and
[site](package.json) manifests. `v0.0.0` is reserved for the unreleased baseline. Releases before
1.0 display **Pre-1.0** alongside the tag. An empty or malformed value fails the build.

Selecting a tag configures URLs and labels for the current checkout. It does not fetch or verify the
Git revision. Each build writes one site to `site/dist/`; see the
[rollout plan](../docs/plans/versioned-documentation.md) for snapshot retention and publication.

### Switch versions

On an assembled site, open the version label in the header and select a release or **Next**. Use Tab
to reach a version, Enter to select it or Escape to close the list. Older releases and previews
offer a shortcut to the latest release. The preview warning also appears without JavaScript.

The selector reads `versions.json` from the parent base. A standalone build, an unavailable or
invalid index, or a single version leaves the static badge in place. Switching checks the equivalent
page with a same-origin `HEAD` request. A match keeps the page and fragment. A missing page opens
the selected version's homepage. If the check times out or fails, stay on the current page and
retry.

## Retain and assemble local snapshots

Use [assemble-site.ts](../scripts/docs/assemble-site.ts) from the repository root. Each input is a
reviewed, smoke-tested build for **one** explicit target. Supply the same parent base used by Astro,
the exact target and its full lowercase Git commit ID. Use a private workspace with no concurrent
writers. Paths are relative to the working directory unless absolute. Output must be new, outside
the input trees, with an existing parent.

For example, given a `v1.2.3` build at `/v1.2.3/` and its verified commit in `COMMIT`:

```sh
work=$(mktemp -d)
node scripts/docs/assemble-site.ts create --dist site/dist --base / \
  --version v1.2.3 --commit "$COMMIT" --out "$work/release"
node scripts/docs/assemble-site.ts verify --snapshot "$work/release"
node scripts/docs/assemble-site.ts assemble --initial \
  --snapshot "$work/release" --out "$work/first"
```

`create` copies the build into `site/` inside the snapshot and writes `snapshot.json` last. The
schema 1 manifest records the version, commit, parent base and sorted file paths, byte counts and
SHA-256 digests. `verify` rebuilds the inventory from disk. Both commands print the identity and
manifest digest as JSON. Pass `--sha256 <digest>` to `verify` to check against a separately trusted
digest. An inventory alone cannot authenticate its source.

Use `--initial` only for a first assembly. For every update, supply the unchanged `versions.json`
from the last successful deployment and one `--snapshot` per retained version, including any
preview. For example, after capturing a `next` build into `$work/preview`:

```sh
node scripts/docs/assemble-site.ts assemble --previous "$work/first/versions.json" \
  --snapshot "$work/release" --snapshot "$work/preview" --out "$work/pages"
```

`assemble` prints and writes `versions.json` (schema 1): `base`, `latest` and `versions` with
`version`, `commit` and manifest `sha256` per entry. Releases sort newest first by semantic version.
Only `next` may change in place, and it never becomes `latest`. The output contains each version's
files and HTML copies from the newest release at unversioned paths. These copies preserve deep links
and load assets from the versioned directory. For previews, `next/paths.json` lists the public files
needed to restore `next/`. Snapshot manifests stay outside the public tree.

Exit codes: `0` success, `2` invalid arguments, `1` verification or filesystem failure. Treat
interrupted output as incomplete and retry into a fresh directory. See
[limits and recovery](../docs/plans/versioned-documentation.md#2-preserve-snapshots).

## Release archives and publication

The [release candidate helper](../scripts/docs/release-candidate.ts) packages the tested snapshot as
`lore-docs-vX.Y.Z.tar.gz`. The [archive format](../scripts/docs/snapshots/archive.ts) is a
restricted gzip-compressed ustar stream: `snapshot.json` first, then regular files under `site/` in
inventory order. Names must fit a 100-byte name field and optional 155-byte directory prefix. The
reader bounds both compressed and expanded bytes, checks each header against the pinned inventory
and verifies file digests before writing. Generic tar archives are not interchangeable.

Before publishing, Release verifies that archive alongside all retained snapshots using the
[same assembly checks as the docs workflow](../scripts/docs/publication/prepare.ts). The automatic
[publication helper](../scripts/docs/publish-site.ts) compares stable tags with the live index,
restores one verified release archive at a time and smoke-tests the root and each version
independently. The [live check](../scripts/docs/publication/live.ts) verifies the deployed index,
root, library, release page and developer-route 404s. Follow the
[Cloudflare guide](../docs/guides/cloudflare.md) for deployment inputs, preview retention and
recovery. Neither helper deploys the site directly.
