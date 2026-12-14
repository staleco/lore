# Configuration and ownership

**Design target.** No configuration files need to be created to develop Lore today.

## Sources of authority

| Owner     | Owns                                                                                                      | Location                                        |
| --------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Lore      | Engine, supported policy schema, CLI and client integrations                                              | This repository                                 |
| Project   | Authoritative Markdown, exclusions, limits, category descriptions, decision rules and writing conventions | Source checkout; policy outside the served tree |
| Developer | Trusted repositories, policy location, access mode, preferences and client registrations                  | Workstation, outside project checkouts          |

The first server will use explicit developer configuration. The registry comes later. The initial
macOS targets are `~/.config/lore/config.json` for preferences and `~/.config/lore/projects.json`
for project mappings. These are proposed locations, not required inputs or a stable file format.

## Example binding

Suppose Atlas has `atlas/docs/`, a policy at `atlas/lore.config.json` declaring `./docs`, and a
separate `atlas-dashboard/` repository. A developer can associate both repositories with Atlas. Both
see the same documents; a write from the dashboard changes the selected Atlas checkout. Starting
Lore from another directory must not change the meaning of `./docs`.

## Resolution contract

1. Accept a trusted client workspace signal or an explicit developer binding. A client's launch
   directory alone is insufficient when it does not identify the workspace.
2. Canonicalize repository paths and require one matching project. Resolve nested working
   directories to their owning checkout. Treat separate worktrees as distinct; a symlink alias is
   not a second grant.
3. Validate the selected policy. Locate a relative root from the policy file, even when the policy
   lives in another checkout. Support compatible existing policy filenames.
4. If a developer mapping also specifies a root, require canonical equality. Reject missing roots,
   conflicting signals and policy or registry files inside the served tree.
5. Create one immutable session containing the verified project, canonical root, validated policy
   and effective mode. New registrations default to read-only. A restriction cannot be relaxed by a
   document, a client request or a tool argument.

On failure expose no tools, counts, categories or conventions. Rebinding requires a new session.
Diagnostic selection is for inspecting a configuration; it cannot redirect a connected client.

See [ADR 0004](../decisions/0004-ownership.md) and [ADR 0005](../decisions/0005-isolation.md).
