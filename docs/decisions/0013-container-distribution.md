---
number: '0013'
title: Container distribution via GitHub Container Registry
date: '2026-12-16'
status: proposed
---

# Container distribution via GitHub Container Registry

## Context

[ADR 0007](0007-releases.md) keeps `@staleco/lore` private (`"private": true` in
[`package.json`](../../package.json)) and runs Lore from a local checkout initially, requiring a
separate decision before public or packaged distribution. Developers and CI environments that want a
pinned, reproducible Node.js 24 runtime without managing a local checkout or global CLI symlink
benefit from an OCI container image published alongside GitHub Releases.

Because Lore is a local-first tool with strict [filesystem confinement](0005-isolation.md) and
[ownership boundaries](0004-ownership.md), packaging Lore in a container must preserve non-root
execution, zero runtime third-party dependencies, explicit project binding and read-only default
access.

## Proposal

Publish multi-architecture (`linux/amd64`, `linux/arm64`) OCI images to GitHub Container Registry
(`ghcr.io/<owner>/lore`, resolved dynamically from the repository) from the root
[`Dockerfile`](../../Dockerfile) via
[`.github/workflows/publish-docker.yml`](../../.github/workflows/publish-docker.yml):

- **Runtime image:** Base on `node:<version>-slim` matching [`.node-version`](../../.node-version).
  Copy only `package.json`, `LICENSE`, `NOTICE` and runtime `src/` files (excluding tests,
  documentation, local policies and development dependencies via
  [`.dockerignore`](../../.dockerignore)). Run as the unprivileged `node` user with a read-only
  root-filesystem-compatible layout.
- **Entrypoints and confinement:** Default `ENTRYPOINT` runs `node /app/src/cli/main.ts` (`CMD`
  `--help`). Running the stdio MCP server overrides `--entrypoint node` and passes
  `/app/src/mcp/server.ts` with an explicit `--config` path and `--read-only` (unless writes are
  intentionally authorized). Callers mount only the required policy file and documentation root
  (`:ro` by default) and never bake policies, registries or documents into the image.
- **Publication triggers:** Opt in with `publish_docker` on a real
  [Release](../../.github/workflows/release.yml) dispatch. Call the reusable workflow after release
  creation, independently of Pages. Direct calls avoid relying on suppressed `GITHUB_TOKEN` events.
  Standalone dispatches default to dry runs. Publish only from `main` for a published stable tag.
- **Verification and provenance:** Resolve the tested commit from the protected annotated tag and
  check the package versions. Test both platforms before rebuilding that revision for GHCR with
  BuildKit SBOM and provenance (`sbom: true`, `provenance: mode=max`). Only the publish job can
  write packages. Use the version and full commit as image tags; select rolling aliases using
  [the protected release history](../guides/github-workflows.md#publish-a-docker-image).
- **Continuous verification:**
  [`.github/workflows/hygiene.yml`](../../.github/workflows/hygiene.yml) enforces `.node-version` ↔
  `Dockerfile` parity and workflow SHA pinning,
  [`.github/workflows/security-audit.yml`](../../.github/workflows/security-audit.yml) runs
  dependency audits, [`.github/workflows/test.yml`](../../.github/workflows/test.yml) enforces
  static checks and test suites including repository boundaries, and
  [`.github/workflows/container-smoke.yml`](../../.github/workflows/container-smoke.yml) runs a
  non-pushing container build + smoke test on Dockerfile/container script changes and manual
  `workflow_dispatch`. The publishing workflow reuses the same smoke checks.

## Alternatives considered

- **Local checkout only:** Simplest and avoids container bind-mount path mapping, but requires every
  user and CI runner to install the exact Node.js 24 release and manage a checkout.
- **Publish `@staleco/lore` to npm:** Requires resolving public npm package naming, build/pack
  boundaries and registry credentials separately; container distribution does not require changing
  `"private": true` in `package.json`.
- **Docker Hub as the primary registry:** Adds external registry credentials and rate limits
  compared with GHCR's native `GITHUB_TOKEN` and repository-scoped permissions.

## Consequences

- `package.json` remains `"private": true` under [ADR 0007](0007-releases.md); npm publication still
  requires a separate decision.
- Containerized invocations cannot use host workstation paths directly unless mounted at matching
  paths; workspace registry mappings and host client adapters remain local-checkout workflows unless
  explicitly bridged.
- Every Node.js pin update in [`.node-version`](../../.node-version) must update
  [`Dockerfile`](../../Dockerfile) in lockstep, enforced by
  [`.github/workflows/hygiene.yml`](../../.github/workflows/hygiene.yml) and
  [`.github/workflows/container-smoke.yml`](../../.github/workflows/container-smoke.yml).
- Acceptance requires verifying a clean container build and smoke run (`version`, `doctor` and
  fail-closed MCP startup under `--read-only`) in CI and a dry-run dispatch of `publish-docker.yml`
  before enabling public package visibility.
- The core OCI image stays Node-only and independent of the optional Go Charm TUI package in
  [ADR 0014](0014-charm-tui-package.md).
