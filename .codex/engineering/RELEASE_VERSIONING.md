# Reviewing Lore versions and releases

Follow [ADR 0007](../../docs/decisions/0007-releases.md). The private [manifest](../../package.json)
owns Lore's version (`0.0.0` marked the initial unreleased baseline; releases are tracked in
[`CHANGELOG.md`](../../CHANGELOG.md)). The [roadmap](../../docs/plans/roadmap.md) describes intended
milestones, not a release history.

## For an approved release preparation

1. Establish scope from the actual changes. Identify compatibility impact, persisted data changes
   and any required migration. Explain the semantic version choice; do not bump during ordinary
   feature work.
2. Keep one authoritative version. Compare installed CLI and MCP identities when those interfaces
   exist, and keep private workspace manifests (`packages/lore-tui/package.json`,
   `site/package.json`) synced with root `package.json` via
   `node scripts/release/sync-workspace-versions.ts` (enforced by
   `check-hygiene.ts --only version-parity` and run automatically in `release.yml`). A registration
   name, protocol revision or GitHub owner is not a package version.
3. Keep the [changelog](../../CHANGELOG.md) Commitizen-managed ([`.cz.toml`](../../.cz.toml)) rather
   than adding hand-written notes during feature work. Cut releases manually via
   [`.github/workflows/release.yml`](../../.github/workflows/release.yml) (`workflow_dispatch` only;
   `dry_run: true` by default on any branch) or local `cz bump` for preparation only. For a real
   release, use the `dry_run_code` from a successful `main` dry run. Repeat the dry run if the
   revision, increment or proposed version changes. A real Release run verifies the assembled site
   and automatically calls the [Cloudflare docs workflow](../../docs/guides/cloudflare.md) under
   [ADR 0022](../../docs/decisions/0022-release-pages.md). GHCR publication is opt-in
   (`publish_docker: false` by default). For independent verification or retries, dispatch
   [`.github/workflows/publish-docker.yml`](../../.github/workflows/publish-docker.yml) on `main`
   with the published tag and `dry_run: true` first. See
   [proposed ADR 0013](../../docs/decisions/0013-container-distribution.md) and the
   [GitHub Actions workflows guide](../../docs/guides/github-workflows.md) for how release and
   publication workflows connect. Review the generated changelog, affected references, upgrade path
   and recovery steps during release preparation. Distinguish a tested local checkout from public
   distribution.
4. Confirm evidence for a clean frozen install and the complete CI gate. The developer owns full
   verification unless explicitly requested under [AGENTS.md](../../AGENTS.md).
5. Report unresolved failures and missing platform evidence. Distinguish release readiness from a
   maintainer's decision to adopt a particular client configuration.

Keep `private: true`. Never commit, tag, push, publish, trigger a release or change a registration
as a side effect of preparing release notes. Public distribution requires a separate decision.
