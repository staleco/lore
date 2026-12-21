# Release-aligned documentation

**[ADR 0021](../decisions/0021-versioned-documentation.md) accepted.** A reader should be able to
use the version reported by `lore version` to find matching instructions. The
[Pages workflow](../../.github/workflows/pages.yml) currently builds one checkout from `main`.
Publishing that output would replace the whole site.

## 1. Identify each build

The [site configuration](../../site/astro.config.mjs) uses one
[build identity](../../site/src/lib/version.ts) for the URL base, documentation label and source
revision. See the [build inputs](../../site/README.md#documentation-versions). Untagged builds show
**Next · Unreleased** even when the package version matches the last release.

Verify both `/` and `/lore` with [version tests](../../tests/site/version.test.ts) and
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

**Durable storage target for Phase 4:** attach `lore-docs-vX.Y.Z.tar.gz` containing `snapshot.json`
and `site/` to the matching GitHub Release. Keep a trusted copy of the last successful index and the
approved preview separately. Preserve the release manifest digest with the verified commit. Do not
rely on expiring workflow artifacts for history. Local tools operate on directories; archive
handling, Git provenance checks and remote transfers belong to the publication workflow. Validate
archive paths, entry types and expanded sizes before extraction.

### Limits and recovery

- Allow up to 1,024 files, 2,048 entries, 16 directory levels including the root, 240 characters per
  relative path, 16 MiB per file and 64 MiB of payload per snapshot. Metadata is capped at 512 KiB
  per file. Accept regular static site files only, without hidden entries or links.
- Allow up to 256 snapshots including `next`, 50,000 output files and 768 MiB assembled, including
  HTML aliases. Exceeding a limit stops assembly. Review capacity before raising a limit; never
  prune releases to make a deployment fit.
- On missing or changed history, recover the original snapshot and trusted index, verify the
  recorded digest and retry in a new directory. Never use `--initial` to bypass a failed update. If
  the original bytes cannot be recovered, stop publication and keep the last good site live.

## 3. Let readers switch versions

**Implemented locally:** the [header selector](../../site/README.md#switch-versions) reads the
shared index, including from unversioned aliases. The
[navigation tests](../../tests/site/version-navigation.test.ts) cover matching pages, missing pages,
failed requests and invalid indexes. The [features map](../reference/features.md#status-legend)
distinguishes release availability from local implementation. Check each **Unreleased** label
against the release candidate before tagging.

Before rollout, verify the selector in a browser on an assembled site at `/` and `/lore`. Check
keyboard use, small screens, both themes, the older-release notice and the static fallback without
JavaScript. The `v0.1.0` backfill needs the navigation controls alongside its original content.

## 4. Connect release and publication

In the [release workflow](../../.github/workflows/release.yml), build and smoke-test the bumped
candidate before tagging. Link release notes to the permanent snapshot. Keep Pages publication
manual: verify that the requested release tag resolves to the tested commit and that the artifact
matches it. Reject a different commit even if both manifests match. A dry run must never publish.

Verify the assembled site before deployment. If publication fails, report the pending snapshot, keep
the previous site available and retry the same release. Exercise recovery with a failed candidate
and a successful retry before enabling the workflow.

## 5. Backfill and verify

The `v0.1.0` tag predates the version-aware builder. Use its original pages, Markdown and assets
with reviewed packaging adjustments for versioned paths and source links. Verify that `lore init`
only initializes the registry there, while the development preview describes project scaffolding.
Check a historical deep link, switching back to the latest version and the release notes link.
Record live evidence after an explicitly authorized deployment.
