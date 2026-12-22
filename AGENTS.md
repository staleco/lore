# Working in Lore

Lore is Stale Co.'s independent, local-first developer knowledge platform. Work in this checkout.
The GitHub owner is `staleco`. The private package name `@staleco/lore` is independent of repository
ownership. Use relative links.

## Start here

The current stage is **[personal MVP 2](docs/plans/personal-mvp.md): project onboarding (`v0.1.0`,
local pre-1.0)**. Test [setup](packages/docs-public/reference/cli.md#cli-setup) only in disposable
homes. Installing or removing the workstation command requires separate explicit authorization. All
six clients support registration inspection. The [OpenCode harness](docs/guides/verify-opencode.md)
is synthetic only. Live client verification exercises (remaining OpenCode MVP 6 live checks) are
**delayed until upgraded hardware** (see
[after a Mac upgrade](docs/plans/roadmap.md#after-a-mac-upgrade))—do not propose them as the next
phase until the developer brings them up after upgrading. The
[verification plan](docs/plans/client-verification.md) still requires separate authorization for any
future live exercises. MCP requires an explicit policy or trusted workspace. Verify the stage
against the [README](README.md), [roadmap](docs/plans/roadmap.md) and actual files before starting
work. A milestone is not permission to begin its implementation.

1. Identify the stage, requested work and affected boundaries.
2. Inspect `git status`, staged and unstaged diffs, and relevant untracked files. Preserve user
   work.
3. Read the applicable sources below. Check existing decisions before proposing a change.
4. Search for existing modules, types, constants, commands, fixtures and tests. Reuse what fits.
5. Identify the smallest coherent change, any risks and the evidence needed to verify it.
6. Follow the planning and approval workflow before editing.

Answer these questions from the repository, not from recollection of another project or chat. Read
only the relevant guidance and combine routes for work that crosses boundaries.

## Sources of truth

- [Architecture](packages/docs-public/architecture/overview.md) describes module responsibilities
  and target boundaries. [Decisions](docs/README.md) record accepted choices and their rationale.
- [Engineering standards](docs/engineering/standards.md) and [testing](docs/engineering/testing.md)
  apply to all contributors. [Contributing](CONTRIBUTING.md) lists repository commands.
- The [documentation index](packages/docs-public/README.md) leads to product knowledge. The roadmap
  owns sequencing and acceptance criteria. Source, tests and manifests establish what actually works
  today.
- This file governs agent operations, approvals and command permissions. `.codex/` contains focused
  instructions for applying those rules. Keep product decisions in `docs/`, not in agent files.

If a request conflicts with an accepted decision, identify the conflict, affected callers and
trade-off before changing the contract. Propose a new Lore ADR for a consequential design change. Do
not silently rewrite rationale or treat intentionally deferred work as a defect.

## Route the task

| Work                                              | Read first                                                                                                                |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Code, configuration, refactors or reviews         | [Coding standards](.codex/engineering/CODING_STANDARDS.md)                                                                |
| Tests and verification                            | [Test guidelines](.codex/engineering/TEST_GUIDELINES.md)                                                                  |
| Markdown and documentation placement              | [Style](.codex/content/DOCUMENTATION_STYLE.md) and [information architecture](.codex/content/INFORMATION_ARCHITECTURE.md) |
| Interface reference                               | [API documentation](.codex/content/API_DOCUMENTATION_STYLE.md)                                                            |
| Architecture, ADRs and migrations                 | [Architecture documentation](.codex/engineering/ARCHITECTURE_DOCUMENTATION.md)                                            |
| Roadmap, sequencing or new capabilities           | [Planning](.codex/engineering/PRODUCTION_PLANNING.md)                                                                     |
| Implemented behavior and acceptance               | [Readiness](.codex/engineering/PRODUCTION_READINESS.md)                                                                   |
| Project selection, policy, diagnostics and access | [Security boundaries](.codex/engineering/SECURITY_BOUNDARIES.md)                                                          |
| Discovery, reads, writes and persistence          | [Filesystem safety](.codex/engineering/FILESYSTEM_SAFETY.md)                                                              |
| MCP transport, schemas and tools                  | [MCP conventions](.codex/engineering/MCP_CONVENTIONS.md)                                                                  |
| Commands, diagnostics and client adapters         | [CLI conventions](.codex/engineering/CLI_CONVENTIONS.md)                                                                  |
| Contracts, extraction, pilot and rollback         | [Compatibility](.codex/engineering/COMPATIBILITY.md)                                                                      |
| Versioning and release preparation                | [Release guidance](.codex/engineering/RELEASE_VERSIONING.md)                                                              |

## Plan and approval

Questions, explanations and read-only investigation do not require a plan. For changes, use normal
conversation rather than a separate plan mode.

1. Investigate read-only. Present a numbered plan listing files to create, modify or delete and why,
   existing code or documents to reuse, tests to add or update, and verification steps. Identify
   prerequisites, risks, unresolved questions, shortcuts and technical debt.
2. Stop before editing or running state-changing commands. Wait for explicit approval. If the
   developer requests a revision, update the plan and wait again.
3. Accept `I approve`, `approved`, `go ahead`, `code`, `do it` or `yes, do it` as approval of the
   immediately preceding plan. Begin that work without re-showing the plan or asking again.

Approval also confirms explicitly listed developer-controlled prerequisites. Do not ask for a second
confirmation of the same information. Ask only when required information was omitted, the scope
materially changes, a separate authorization is needed, or a security condition cannot be
established by attestation.

Ordinary approval does not authorize destructive operations, credential changes, external writes,
remote mutations, deployments, publication or changes to developer registrations. Those require
specific explicit authorization. The Git restrictions below always apply.

### Shortcuts

- `code` alone applies to the last discussed plan. Without a plan, ask what to build.
- Additional text on an approval modifies the plan before work starts. Honor the recognized
  verification modifiers below. Clarify material scope changes rather than assuming consent.
- `code, full` and `approved, full` expand verification for this slice only.
- `code, fast` and `approved, fast` mean exactly `code, skip verification` and
  `approved, skip verification`. They do not reduce implementation quality or scope.
- `skip verification` alone changes verification for this task, not approval. Do not implement an
  unapproved plan. If `full` conflicts with `fast` or `skip verification`, clarify before acting.

### Draft a commit message

- When a user message begins with `draft` (such as `draft`, `draft staged`, or
  `draft focus on auth`), do not inspect git or write the message yourself. Immediately delegate the
  full prompt to the `commit-drafter` subagent.
- If subagents aren't available continue to When Subagents aren't available instructions

### When Subagents aren't available

When the message begins with `draft`, inspect `git status`, `git diff` and `git diff --cached`.
Account for relevant untracked files. Treat additional text as context. Return the draft in one
copyable code block, with no commit command:

- Use Conventional Commits: `type(scope): imperative summary`, at most 72 characters.
- Use only one scope in a draft commit message (do not list multiple or comma-separated scopes;
  choose the single primary scope when changes span areas).
- Treat `release` as a protected scope reserved for release commits
  ([`.github/workflows/release.yml`](.github/workflows/release.yml)); never use `release` as the
  scope in a draft commit message.
- Follow with high-level, outcome-focused bullet points summarizing behavior and intent rather than
  enumerating file paths, not paragraphs.
- Keep each bullet point on a single line with no continuation indents.
- Never create the commit. If Git metadata is unavailable, disclose the missing evidence instead of
  inventing a diff.

## Protect developer work

### Git and concurrent edits

- Never commit, amend or push. Leave changes uncommitted for developer review. Keep the
  [Git command restrictions](.codex/rules/git.rules) in force.
- Do not stage, reset, stash, discard, overwrite or reorganize unrelated work. Do not initialize Git
  or change remotes as a workaround for missing metadata.
- A dirty working tree is expected. Do not require a clean tree, a commit or a stash to begin a
  phase. Incorporate overlapping changes carefully when intent is clear. Stop for a genuine conflict
  or ambiguous scope.
- If Git inspection is unavailable, state the limitation, inspect files directly and continue only
  where the intended edits are clear. Review changed and newly created files before handoff.

### Protected files and command output

Treat `.env.local`, `.env.test.local`, `.env.staging.local`, `.env.production.local`, `.dev.vars`
and ignored credentials or local configuration as developer-owned and read-only. Never create, edit,
format, replace, rename, truncate or delete them without explicit approval naming the exact file and
change. Never expose secrets while inspecting files.

If `.env.example` or `.env.op` exists, edit it only as a template in an explicitly approved task.
Use controlled file edits and never include resolved credentials or machine-specific settings.

Keep generated command output in memory or under a fresh directory created with `mktemp -d`. Never
use an existing repository file as a temporary destination. Before using `>`, `>>`, `tee`,
`--output`, `--output-file` or `--outputFile`, resolve and report the output destination. Never
direct command output to any environment file, including templates.

## Engineering priorities

Correctness, safety, efficient resource use and maintainability take precedence over speed. Prefer
proven techniques and clear names. Explain significant performance trade-offs and flag even small
shortcuts. Do not leave a TODO in place of a design.

- Use strict, erasable TypeScript and ESM. Verify installed APIs and use existing dependencies. Keep
  configuration external to domain logic and inject validated values at boundaries.
- Keep files focused, functions small and nesting shallow. Follow the size limits and required
  refactoring pass in [coding standards](.codex/engineering/CODING_STANDARDS.md).
- Bound filesystem work, result collection, memory and process lifetime. Avoid repeated scans,
  unbounded caches, global project state and speculative abstractions.
- Preserve behavior during structural refactors. Keep code movement separate from contract changes.
  Do not introduce a temporary compatibility layer without a concrete need and removal criteria.
- During an approved migration, identify any intentionally incomplete intermediate state. Preserve
  data integrity and access controls at every step. Explain unavailable checks and continue only
  within approved scope. Never characterize a partial implementation as final acceptance.

## Lore invariants

### Ownership and isolation

- Keep the package private and independently verifiable. Do not add sibling imports, linked
  packages, submodules, adopter policies or workstation registrations. Use only synthetic examples
  and fixtures. Never copy private documentation, excerpts, tool responses or logs into Lore.
- Keep project-owned policy separate from developer-owned mappings and client configuration. Follow
  the [binding contract](packages/docs-public/architecture/configuration.md) before discovery,
  metadata or tool advertisement. No default project or request-driven switch of session authority.
- Enforce [filesystem confinement](packages/docs-public/architecture/security-and-isolation.md) for
  every document operation. Respect Markdown restrictions, exclusions, byte limits and edit or
  overwrite consent. Default new registrations to read-only. Hide and reject both mutations in
  restricted sessions.
- Document operations never invoke Git or a shell. Leave edits in the source working tree. Tests
  must never mutate real documents, home directories, registries or client settings.

### Interfaces and migration

- Keep document operations independent of MCP, CLI and client adapters. Preserve the
  [MCP contract](packages/docs-public/reference/mcp-compatibility.md). Reserve protocol stdout for
  JSON-RPC frames; separate CLI output and sanitize diagnostics.
- Preserve the existing StaleHub server, policy, release safeguards and registrations throughout
  migration. It remains the rollback target. A compatibility check, release or successful probe does
  not authorize a pilot, adoption or retirement. Follow the [roadmap](docs/plans/roadmap.md).
- Implement generic capabilities in Lore. Project-specific workflows, governance and feedback
  records stay with their owners.

## Verification permissions

### Environment and scope

Use bare `pnpm` and the versions pinned by [`.node-version`](.node-version) and `packageManager` in
[`package.json`](package.json). Do not work around mismatches by reinstalling with other versions.
Report the mismatch and the environment needed for validation.

Inspect scripts and their transitive commands before running them. Run resource-intensive checks
serially and wait for each final exit status. Select checks for the changed behavior only. A passing
aggregate cannot justify omitting a needed focused check or rerunning unrelated suites.

### Default checks

When applicable, agents may run:

- `pnpm typecheck`, `pnpm lint` and `pnpm format:check`.
- `pnpm exec biome format <files>` for scoped formatting checks.
- `pnpm exec vitest run <test-file>` for focused unit behavior and `pnpm test:boundaries` for
  relevant repository boundary changes.
- Read-only inspection, including `git diff --check` where Git is available.

`pnpm test` runs the full suite. `pnpm check` includes it. Both require an explicit request for the
exact command, including aliases and wrappers. The full gate documented for contributors and CI is
not default agent permission. Never use an aggregate to bypass a restriction.

Builds, full suites, release or remote registry operations, runtime acceptance, artifact and link
check commands, persistent processes and live client operations are developer-owned unless the
developer requests the exact command. Inspect references directly for documentation changes.
Permission to run a check does not authorize external changes.

### Phased work

For each intermediate slice, limit checks to applicable type, package, lint, formatting and focused
unit checks. Defer integration, workflow and other full-plan acceptance checks. Report exact
commands, outcomes and planned deferrals separately from environment limitations. If a safety,
data-integrity or correctness risk cannot be assessed responsibly within scope, stop and explain it.

`approved, full` or `code, full` permits all locally supported, materially relevant checks for that
slice, including focused integration and workflow tests. It does not authorize developer-owned
commands, unrelated checks or external actions. Return to normal limits for subsequent slices.

When the entire approved plan is implemented, run the applicable, permitted local acceptance checks.
Do not claim a deferred or unavailable check passed. Respect developer-owned commands even at final
acceptance.

### Explicit verification skip

With `skip verification` or its approved aliases, run no validation commands for this task,
including formatting, lint, tests, type checks, builds or workflow checks. Still review the edits
manually for correctness, scope and unintended changes. Report each skipped check as
`Not run — explicitly skipped by developer`. Resume normal verification on the next task.

## Handoff

Update affected guidance and contracts alongside changes. Do not hand-edit the
[changelog](CHANGELOG.md); it is generated from Conventional Commits by Commitizen
([`.cz.toml`](.cz.toml)) on version bumps. Apply the
[definition of done](.codex/engineering/CODING_STANDARDS.md) and report:

1. Files created, modified or removed and why.
2. Exact verification commands, outcomes and outstanding evidence. Distinguish planned deferral,
   `Not run — developer-owned verification`, explicit skips and environmental limitations.
3. Assumptions and unresolved questions.
4. Behavior changes, trade-offs, debt, remaining risks and any pre-existing violations relevant to
   the task. Keep the report proportional to the work.
