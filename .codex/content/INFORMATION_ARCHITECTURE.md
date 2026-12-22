# Placing Lore knowledge

Identify the owner and audience before choosing a file. Use the existing page for the subject when
one exists. Link to the original decision rather than duplicating its requirements in several
places.

| Question the reader needs answered                        | Where to edit                                                                                                                                                           |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Is this for people using Lore or people maintaining it?   | Public categories under `docs/`, or the [developer index](../../docs/developer/README.md) ([ADR 0025](../../docs/developer/0025-public-and-developer-documentation.md)) |
| What works today and how do I start?                      | [README](../../README.md)                                                                                                                                               |
| How do I contribute or report a concern?                  | [Contributing](../../CONTRIBUTING.md) or [security](../../SECURITY.md)                                                                                                  |
| What are the module boundaries and invariants?            | [Architecture](../../docs/architecture/overview.md)                                                                                                                     |
| Why was a durable choice made?                            | [Decision records](../../docs/developer/README.md)                                                                                                                      |
| What engineering and testing standards apply to everyone? | [Standards](../../docs/developer/engineering/standards.md) and [testing](../../docs/developer/engineering/testing.md)                                                   |
| What comes next and what evidence is required?            | [Roadmap](../../docs/developer/plans/roadmap.md)                                                                                                                        |
| What must a caller send, and what can it expect?          | `docs/reference/`, with explicit implementation status                                                                                                                  |
| What changed for users?                                   | [Changelog](../../CHANGELOG.md)                                                                                                                                         |
| How should an agent work on a task?                       | [AGENTS.md](../../AGENTS.md) for common rules; `.codex/` for task guidance                                                                                              |

## Ownership checks

- Keep Lore's documentation independent of project-owned policies, templates, workflows, decision
  sequences and feedback records. An adopter request is evidence for a need, not a Lore decision.
- Distinguish the private package identity from repository ownership. A transfer does not rename the
  package, alter product terminology or authorize changes to client registrations.
- Keep developer mappings, access modes and client settings out of project content. Use synthetic
  examples to explain [configuration ownership](../../docs/architecture/configuration.md).
- Publish only user-facing material from `docs/`: the index, assets, architecture, guides and
  reference. Keep decisions, engineering practice and plans in `docs/developer/`; the site does not
  route them, and public links fall back to repository source URLs.
- For moves, check incoming links and index entries, preserve decision numbers and explain any
  change in meaning separately from relocation. Add a route from the [index](../../docs/README.md)
  or a section index to new product documentation.
