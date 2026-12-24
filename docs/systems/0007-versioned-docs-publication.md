# SDR-0007: Publish a versioned documentation site

- **Status:** Proposed
- **Last reviewed:** 2026-12-23
- **Decision:**
  [ADR-0026: Separate documentation roots and host the public site on Cloudflare](../decisions/0026-documentation-roots.md)

## Problem and workload

When a maintainer releases `v0.2.0`, readers following a `v0.1.0` link must still get the original
page. Unversioned links should open the newest stable release, even after a retry for an older tag.
An existing `next/` preview must survive both operations.

Each release, manual retry or preview refresh assembles the full site. The first release needs one
snapshot. Each subsequent run downloads, verifies and checks every retained release, even if only
one page changed. Expect that work to dominate the cost as history grows.

## Constraints and assumptions

`LORE_DOCS_URL` is `https://lore.staleco.com/docs`. The deployment base is `/`. Astro takes public
Markdown from the [allowlisted collection](../../site/src/content.config.ts) in
`packages/docs-public/`. Developer records under `docs/` stay in the repository.

Let `P` and `V` count previous and candidate snapshots, including any preview. The
[assembler](../../scripts/docs/snapshots/assemble.ts) allows up to 256. The
[file budgets](../../scripts/docs/snapshots/files.ts) allow 16 MiB per file, 1,024 files and 64 MiB
per snapshot, and 20,000 files and 768 MiB for the site including aliases and metadata. The site
budget can run out well before the snapshot limit. The workflow allows 40 minutes to package, 15 to
deploy and six to verify live. Publication requires GitHub and the public origin.

## Design and execution flow

1. The [workflow](../../.github/workflows/pages.yml) serializes releases and manual publication
   through `github-pages`. Release checks the candidate before tagging. After release, automatic
   publication must reproduce the checked index digest with that tag as latest.
2. [Preparation](../../scripts/docs/publication/prepare.ts) reads stable tags and the live
   `/versions.json` without sending repository credentials to the site. The
   [planner](../../scripts/docs/publication/plan.ts) permits only the requested stable addition. A
   missing index needs [first-publication evidence](../decisions/0024-unversioned-pages.md).
3. Verify each annotated tag, manifest and release archive before unpacking. Restore any preview
   using `next/paths.json` and verify its inventory unless a reviewed refresh supplies a new build.
4. Sort snapshot headers by version. Compare the candidate with prior history, then
   [verify each payload](../../scripts/docs/snapshots/verify.ts) while staging a fresh directory.
   Copy the latest stable HTML to unversioned paths. Keep assets under their versions. Write the
   preview path list when needed and the new index. Smoke-test the root and every mount.
5. [Prepare the Worker](../../.github/actions/prepare-docs-deployment/action.yml) without
   credentials and compare its assets byte for byte with the assembly. A dry run stops here. On an
   approved live run, the deploy job retrieves the artifact by ID, checks its digest and repeats
   preparation. Only the prebuilt deployment receives Cloudflare credentials.
6. [Live verification](../../scripts/docs/publication/live.ts) compares digests for the index, `/`,
   `/docs/` and the requested release homepage. Four developer routes must return HTTP 404.

## Data structures, algorithms, and alternatives

| Approach                         | Operation              | Time                | Extra space | Assumptions                        |
| -------------------------------- | ---------------------- | ------------------- | ----------- | ---------------------------------- |
| Map keyed by version             | Check retained history | O(V + P) expected   | O(V)        | Expected constant-time lookup      |
| Search candidate array per entry | Check retained history | O(P × V) worst case | O(1)        | Bounded version and digest lengths |

Both compare the base and require every prior version to remain. Only `next` may change identity.
The map makes a missing version easy to identify without repeated scans. Neither approach avoids
reading every payload byte. Preparation unpacks releases sequentially, so it need not hold every
archive in memory. The runner still needs disk for both unpacked inputs and staged output.

## Failure modes

Missing history, a changed release digest, an exceeded budget or an asset mismatch stops preparation
before deployment. Recover original archives rather than rebuilding a tag from `main`. A failed live
check can follow a successful deployment. Inspect the served index and follow the
[same-tag retry procedure](../guides/cloudflare.md#retry-a-pending-release). Restoring an older
deployment could remove a published version.

## Evidence and validation

- **Correctness:** [Assembly tests](../../tests/ci/assemble-site.test.ts) check backfills, changed
  bytes and cleanup. [Publication tests](../../tests/ci/docs-publication.test.ts) exercise history
  and preview retention. [Live-check tests](../../tests/ci/docs-live.test.ts) simulate stale pages
  and exposed developer routes. The workflow exists, but
  [live cutover](../plans/versioned-documentation.md#6-move-the-public-site-to-cloudflare) still
  needs verification.
- **Performance:** The budgets are enforced limits, not measurements. On one runner, compare one,
  ten and fifty synthetic releases of 100 files and 4 MiB each. Record download, verification and
  smoke-test durations separately, along with peak disk use and memory.
- **Revisit when:** If runs approach the packaging deadline or asset budget, compare full assembly
  with storing immutable snapshots separately and updating only the index and aliases. Require
  equivalent history checks and recovery before changing the design.

## Related records

[Versioned documentation](../decisions/0021-versioned-documentation.md) ·
[Release publication](../decisions/0022-release-pages.md) ·
[History verification](../decisions/0023-pages-history.md)

[System index](README.md#system-index)
