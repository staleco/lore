# Release-aligned documentation

**[ADR 0021](../decisions/0021-versioned-documentation.md) accepted.** A reader should be able to
use the version reported by `lore version` to find matching instructions. Each
[Cloudflare deployment](../guides/cloudflare.md) must include the complete published history.

## 1. Identify each build

The [site configuration](../../site/astro.config.mjs) uses one
[build identity](../../site/src/lib/version.ts) for the URL base, documentation label and source
revision. See the [build inputs](../../site/README.md#documentation-versions). Untagged builds show
**Next · Unreleased** even when the package version matches the last release.

Verify the root and a subpath mount (for example `/docs`) with
[version tests](../../tests/site/version.test.ts) and
[link tests](../../tests/site/docs-links.test.ts). Check rendered navigation, assets and source
links in a preview and a tagged build before rollout. Manifest agreement alone cannot prove the
checkout is the release commit.

## 2. Preserve snapshots

**Implemented locally:**
[snapshot creation, verification and assembly](../../site/README.md#retain-and-assemble-local-snapshots).
Each snapshot holds a single build and a deterministic inventory. The assembler checks every payload
against its manifest and compares previously published releases with the trusted prior index. Root
HTML aliases keep bookmarks working without duplicating release assets. The public index is written
last. The [snapshot tests](../../tests/ci/docs-snapshots.test.ts) and
[assembly tests](../../tests/ci/assemble-site.test.ts) use disposable trees.

**Durable storage:** the matching GitHub Release holds `lore-docs-vX.Y.Z.tar.gz` containing
`snapshot.json` and `site/`. [ADR 0023](../decisions/0023-pages-history.md) uses protected tags to
verify these archives and the deployed site to recover the live index and preview. Expiring workflow
artifacts are only for handoff and short-term recovery.

### Limits and recovery

- Allow up to 1,024 files, 2,048 entries, 16 directory levels including the root, 240 characters per
  relative path, 16 MiB per file and 64 MiB of payload per snapshot. Metadata is capped at 512 KiB
  per file. Accept regular static site files only, without hidden entries or links.
- Allow up to 256 snapshots including `next`, 20,000 output files and 768 MiB assembled, including
  HTML aliases and metadata. This fits the Workers Free file count and keeps each file below
  Cloudflare's 25 MiB limit. Exceeding a limit stops assembly. Review capacity before raising a
  limit; never prune releases to make a deployment fit.
- On missing or changed history, recover the original snapshot and trusted index, verify the
  recorded digest and retry in a new directory. Never use `--initial` to bypass a failed update. If
  the original bytes cannot be recovered, stop publication and keep the last good site live.

## 3. Let readers switch versions

**Implemented locally:** the [header selector](../../site/README.md#switch-versions) reads the
shared index, including from unversioned aliases. The
[navigation tests](../../tests/site/version-navigation.test.ts) cover matching pages, missing pages,
failed requests and invalid indexes. The
[features map](../../packages/docs-public/reference/features.md#status-legend) distinguishes release
availability from local implementation. Check each **Unreleased** label against the release
candidate before tagging.

Before rollout, verify the selector in a browser on an assembled site at `/docs` and a versioned
`/vX.Y.Z/docs/` mount. Check keyboard use, small screens, both themes, the older-release notice and
the static fallback without JavaScript.

## 4. Connect release and publication

**Implemented locally:** under [ADR 0022](../decisions/0022-release-pages.md), the
[release workflow](../../.github/workflows/release.yml) checks the full site before tagging, pins
the manifest and archive digests in the tag and links the permanent snapshot in release notes. It
then calls the [docs workflow](../../.github/workflows/pages.yml) to reproduce the verified index,
deploy and check the live site. Standalone dispatches default to dry runs. The
[live verification](../../tests/ci/docs-live.test.ts),
[archive](../../tests/ci/docs-archive.test.ts), [provenance](../../tests/ci/docs-provenance.test.ts)
and [recovery](../../tests/ci/docs-publication.test.ts) tests use synthetic data.

The [Release dry run](../guides/github-workflows.md#cut-a-release) verifies the candidate archive
and shows the proposed changelog in the job log. Live verification is outstanding.

## 5. Verify the first deployment

Confirm the
[first release prerequisites](../guides/cloudflare.md#prerequisites-and-repository-setup). The
withdrawn `v0.1.0` has no published snapshot to backfill. The replacement starts from `0.0.0` with
no stable tags. Expect `v0.1.1` as the only stable entry in `/versions.json`, with its permanent
snapshot at `/v0.1.1/`. If the live index references the withdrawn tag, stop and follow the
[recovery guide](../guides/cloudflare.md#retry-a-pending-release). Verify the release notes link,
root and versioned URL after an authorized deployment. Check historical deep links and switching
back to the latest version when the next release ships.

## 6. Move the public site to Cloudflare

**Implemented locally under [ADR 0026](../decisions/0026-documentation-roots.md).** The
[publication workflow](../../.github/workflows/pages.yml) targets Workers Static Assets. The custom
domain served the placeholder after the failed `v0.1.0` deployment. Automatic deployment with the
forwarded secrets and live verification remain pending.

1. Check stable tags, release assets and the live index. If snapshots already exist under `/lore/`,
   stop and plan how to preserve their URLs and digests. Never rewrite archived snapshots to change
   their base. For an empty history, test the
   [first publication checks](../decisions/0024-unversioned-pages.md) at the new origin. A parking
   page or redirect fails those checks.
2. After separate authorization, complete
   [setup](../guides/cloudflare.md#prerequisites-and-repository-setup). The
   [release candidate](../../scripts/docs/release-candidate.ts) requires
   `LORE_DOCS_URL=https://lore.staleco.com/docs` and derives `/` as the deployment base.
3. Run a Release dry run. Confirm archive verification, preview retention, smoke checks and
   byte-for-byte comparison of the CLI output with the assembly. Verify the release notes, Docker
   and npm links against that origin. Check that dry runs cannot access deployment credentials.
4. After an authorized release, verify HTTPS, `/docs` → `/docs/`, a guide, `versions.json`, the
   permanent snapshot and version switching. Confirm `/docs/decisions/`, `/docs/plans/` and both
   `/docs/guides/github-pages/` and `/docs/guides/cloudflare/` return 404. Rehearse recovery with a
   same-tag dry run. Keep the prior site available until verification passes. Retire GitHub Pages
   separately after reviewing existing bookmarks.

If verification fails, pause publication and keep the last verified deployment available. Before
publishing a version, restore the previous workflow and URL together if necessary. After publishing,
recover the verified artifact at the same base and retry the same tag.
