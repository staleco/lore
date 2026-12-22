# Reviewing Lore readiness

Assess a specific milestone against its [exit criteria](../../docs/developer/plans/roadmap.md).
Identify the revision or file state reviewed, platform, runtime and evidence. Separate verified
behavior, known failures, missing evidence and capabilities intentionally scheduled for later.

## Review the applicable boundaries

- **Foundation:** the pinned toolchain, private manifest, lockfile and CI can operate without an
  adopter checkout. A clean install is a separate check from an already installed working tree.
- **Engine:** allowed operations succeed, rejected operations preserve data, file and result limits
  hold, and configuration is independent of the launch directory.
- **Interfaces:** startup, interruption, timeouts and shutdown are predictable. Output obeys the
  contract and excludes private data. Diagnostics distinguish installation from connection.
- **Resolution:** conflicting signals stop discovery. Concurrent projects remain isolated. Registry
  failures preserve the last valid state.
- **Client adoption:** each claimed platform has verified binding, access mode, preservation of
  unrelated settings, explicit maintainer acceptance and demonstrated rollback.
- **Release:** use the [versioning checklist](RELEASE_VERSIONING.md). Identify upgrade, recovery and
  compatibility evidence for the target version.

Do not infer readiness from a version, an accepted ADR or a passing unit test alone. Report the
smallest missing proof and who can obtain it. If verification requires an unapproved command or live
registration change, record it as outstanding under the [agent rules](../../AGENTS.md).
