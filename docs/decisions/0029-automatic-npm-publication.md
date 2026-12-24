---
number: '0029'
title: Resolve the npm publication method before release confirmation
date: '2026-12-23'
status: proposed
---

# Resolve the npm publication method before release confirmation

## Context

[ADR 0027](0027-release-npm.md) separates staging the first version from publishing subsequent
versions. Selecting `bootstrap` for a dry run does not register the package. Switching to `publish`
for the live run then fails because trusted publishing still has no registered package to use.

## Decision

Keep **Dry run** enabled by default. Use a separate **Publish npm package** checkbox, off by
default, to request npm delivery. Run the native package checks and public registry preflight on
every dry run. When delivery is requested, [Release](../../.github/workflows/release.yml) resolves
the method before confirmation:

- Only a public registry HTTP 404 selects `bootstrap`. Staging uses a short-lived scoped token. A
  maintainer approves the staged version on npm with 2FA.
- A registered package with an eligible newer candidate selects `publish` through OIDC.
- A pending first stage, invalid inventory, conflicting version or failed lookup stops the run.

Show the method and prerequisites in the dry-run summary. Bind the resolved method, including
`disabled`, to the revision, increment, proposed version and tarball integrity in the confirmation
code. Recompute the method for the live run and reject a mismatch before pushing the tag. The
[tag workflow](../../.github/workflows/publish-npm.yml) rechecks eligibility for the confirmed
method only. A delivery error never selects a different credential.

## Alternatives

Keeping the dropdown requires maintainers to pick the same authentication method twice. Choosing a
method only after tagging would allow registry changes to select credentials the maintainer never
reviewed.

## Consequences

Automation must supply a Boolean `publish_npm`. A public lookup cannot prove write access or
distinguish a genuinely new package from an unexpectedly missing listing. Review the method before
the live run. Use the original method and verified artifact for
[retries](../guides/github-workflows.md#verify-or-recover-a-delivery).

Verify [registry selection](../../tests/ci/npm-publication.test.ts) with synthetic responses and
[confirmation](../../tests/ci/dry-run-code.test.ts) with changed methods and package bytes. Hosted
evidence requires a first stage, approval and subsequent trusted publication.
