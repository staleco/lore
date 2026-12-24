---
number: '0027'
title: Publish npm packages through Release
date: '2026-12-23'
status: proposed
---

# Publish npm packages through Release

## Context

[ADR 0020](0020-npm-distribution.md) separates the standalone npm package from the private
workspace. A manual package build and a second release decision can select different versions or
bytes. The GitHub Release workflow starts at the parent of the commit it eventually tags. npm
provenance identifies the dispatch commit, even when a job checks out a different revision.

## Decision

Make [Release](../../.github/workflows/release.yml) the entry point for npm distribution. Test the
bumped package on Intel macOS in dry and live runs. Include the npm selection and SHA-512 integrity
in the release confirmation. Keep registry writes disabled by default under
[ADR 0007](0007-releases.md).

After publishing the GitHub Release, dispatch the
[npm workflow](../../.github/workflows/publish-npm.yml) on its protected tag. Transfer the tested
archive from the original run. Check the tag, release commit, parent revision, artifact identity and
bytes before allowing either operation:

- `bootstrap` stages the first version for maintainer approval on npm with 2FA. A temporary scoped
  token without 2FA bypass authenticates that step because trusted publishing requires an existing
  package.
- `publish` uses OIDC and verifies the public version, integrity and `latest`. A missing package
  never authorizes a confirmed `publish` operation to switch to `bootstrap`.

[ADR 0029](0029-automatic-npm-publication.md) proposes resolving the method from the Release
checkbox and the registry before confirmation. The tag workflow still receives an explicit method.

## Alternatives

- A reusable publication job inherits the original dispatch SHA, so its provenance would identify
  the pre-bump commit.
- A separate manual build requires the maintainer to select and transfer the correct artifact.
- A permanent token with 2FA bypass extends publishing authority beyond the trusted workflow.

## Consequences

Release requires an Intel runner and the dispatch job needs Actions write permission. The GitHub
Release can succeed before npm fails. Retry only the confirmed artifact while it is available.
Staging creates a public placeholder; the actual first version remains pending until npm approval.

Verify the [operator sequence](../guides/github-workflows.md#publish-the-npm-package) with a dry
run, an authorized first stage and a subsequent OIDC release. Compare the public registry digest
with the Release summary and check that provenance identifies the tagged commit.
