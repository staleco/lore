# Editing Lore documentation

Use the [documentation index](../../docs/README.md) to find the authoritative page. For changes that
affect placement or ownership, start with [information architecture](INFORMATION_ARCHITECTURE.md).

## Write for a developer with only Lore installed

- Lead with the task, decision or guarantee. Label proposed behavior explicitly. Verify claims about
  available commands against the manifest and implemented entrypoints.
- Prefer a short example with observable results over a list of aspirations. Name prerequisites,
  expected errors and the effect on the working tree. Clearly label illustrative commands.
- Use invented projects, relative paths and synthetic Markdown. Never include real document
  excerpts, configuration dumps, private tool responses, credentials or personal workstation paths.
- Explain why a constraint exists. Preserve rationale, meaningful history, verification evidence and
  deliberately deferred decisions during edits.
- Use repository-relative links to the governing decision or contract. Avoid links tied to a GitHub
  owner, a particular workstation or another repository's directory layout.

## Choose the audience

Publish setup, contracts and architecture that a Lore user needs under `docs/`. Keep decisions,
engineering practice, plans and other maintenance material in `docs/developer/`. The site routes
only the public categories; see
[ADR 0025](../../docs/developer/0025-public-and-developer-documentation.md).

## Match the document type

Follow [Lore's ADR format](../../docs/developer/README.md) for decisions. Other pages use their
existing conventions; do not impose an adopting project's metadata requirements. Keep `docs/`
readable without an agent, a special renderer or an MCP connection.

For reference pages use [API documentation style](API_DOCUMENTATION_STYLE.md). For architecture and
migration documents use [architecture guidance](../engineering/ARCHITECTURE_DOCUMENTATION.md).
Review affected links, examples and headings before handoff.
