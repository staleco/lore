# Reviewing compatibility and migration

Start with the [MCP target](../../packages/docs-public/reference/mcp-compatibility.md) and
[adoption sequence](../../docs/plans/roadmap.md). Identify what a caller or project could observe
before changing a contract. Distinguish stable behavior from implementation details.

## Compare like for like

1. Use identical synthetic policies and equivalent fresh trees for each implementation. Keep
   expected behavior independently testable in Lore. A comparison against a previous server is an
   optional local exercise, never a CI dependency.
2. Compare all seven MCP tools, their arguments, field shapes, errors, defaults and bounds. Compare
   the five-tool read-only catalog and denial of both direct mutation calls. Check policy path
   bases, discovery, filters, decision arithmetic, line ranges and resulting file contents.
3. Allow intentional differences in software identity and project-neutral text. Verify consistency
   within each process. Do not normalize away mismatched roots, modes, policy or unexpected output.
4. For CLI or persisted data changes, identify existing callers, exit codes, data formats and
   downgrade implications. Explain compatibility breaks and recovery before implementation.

## Protect the migration

Preserve the existing StaleHub server, policy, registrations and release safeguards. No shared
fixtures may contain private project material. A successful synthetic comparison is not approval to
change a client.

For a separately authorized pilot, follow the roadmap's one-client sequence. Capture the previous
registration locally, verify the actual binding read-only and rehearse restoration even on success.
Stop on unexpected behavior. Never reset documents during rollback. Record only sanitized evidence
of client, versions, mode, results and maintainer acceptance. Review retirement separately after all
clients have moved and recovery has been demonstrated.
