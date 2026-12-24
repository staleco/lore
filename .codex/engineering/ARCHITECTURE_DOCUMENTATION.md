# Documenting architecture and migrations

Read the [architecture overview](../../packages/docs-public/architecture/overview.md), applicable
[decisions](../../docs/README.md) and [roadmap](../../docs/plans/roadmap.md). Follow
[documentation style](../content/DOCUMENTATION_STYLE.md). Keep agent procedures here and record
product design in Lore's own `docs/`.

## Choose the right record

- **Architecture page:** explain the problem, current implementation, target state and relevant
  boundaries. Trace a representative operation from caller to result, including failure behavior.
- **Decision:** describe the constraint, alternatives, choice and consequences. Follow Lore's
  numbering and status rules. Preserve accepted rationale when a later decision supersedes it.
- **System Design Record:** use an [SDR](../../docs/what-is-sdr.md) when a reviewer needs to compare
  designs for one workload or understand failure modes beyond what the ADR and tests explain. Follow
  the [system index and conventions](../../docs/systems/README.md). Link the governing ADR and
  distinguish measured performance from derived bounds.
- **Plan:** identify the sequence, affected files, dependencies, risks and evidence required for
  each milestone. Link decisions rather than restating them as new requirements.

## Check boundaries

Identify which module owns each rule and which imports and side effects are forbidden. Explain how
authority is established, where untrusted input becomes validated state and which outputs can reveal
project information. Distinguish tools that access documents from tools that manage local settings.
Name the tests that establish the boundary or label them as planned.

## For migrations

Separate code movement from changes to contracts, persisted data, permissions and client setup.
Describe how to compare results, what stops the pilot, who accepts it and how to restore the prior
registration. Identify retirement as a separate decision. Mark temporary compatibility behavior
clearly. Never turn an adopter-specific policy into a Lore default.
