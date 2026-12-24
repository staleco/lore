# Changelog

Generated from Conventional Commits on version bumps via Commitizen ([`.cz.toml`](.cz.toml)).

## v0.1.0 (2026-12-24)

### Feat

- **ci**: clarify release settings and dry-run confirmation
- **ci**: resolve npm publication method before confirmation
- **telemetry**: add saved opt-out preference and CLI commands
- **telemetry**: bundle the PostHog project token in npm releases
- **telemetry**: add opt-in product analytics to CLI and MCP
- **npm**: integrate npm delivery into the Release workflow
- **docs**: target Cloudflare Workers for documentation
- **npm**: add manual dry-run workflow to publish the package
- **ci**: retire docs recovery gate from release and Pages
- **npm**: package standalone CLI and allow first Pages publish
- **ci**: restore Pages history from releases and live site
- **ci**: name release runs and clarify dispatch inputs
- **ci**: gate releases on dry runs and wire Docker opt-in
- **docs**: publish Pages from verified releases
- **docs**: automate versioned publication and archive provenance
- **docs**: add site version switching and MCP setup guide
- **docs**: add version-aware builds and snapshot assembly
- **cli**: scaffold project policy and docs with lore init
- **cli**: add per-command help pages and align completions
- **cli**: align shell completions with help flags
- **stabilization**: recover unreadable progress and freeze contracts
- **docs**: verify internal Markdown anchors and benchmark audits
- **tui**: surface docs audit findings and add --errors-only flag
- **docs**: add confined read-only lore docs check audit command
- **tui**: add onboarding policy check and ADR template preview
- **cli**: add read-only policy template and check commands
- **adr**: add read-only lore adr template command with JSON output
- **cli**: add shell completions and TUI overview diagnostics
- **tui**: add read-only skill template preview in 4 Skills view
- **cli**: add --json output for status and doctor
- **skills**: add read-only portable lore skill template command
- **tui**: add opt-in learning progress actions in 4 Skills view
- **tui**: display opt-in local learning progress in 4 Skills view
- **cli**: add opt-in --json output contract for read-only commands
- **skills**: add opt-in per-project local learning progress
- **skills**: add CLI --focus parity and Charm TUI 4 Skills view
- **mcp**: expose read-only enablement skills via MCP prompts
- **cli**: add portable read-only developer enablement skills (ADR 0016)
- **tui**: prefill onboard wizard from assisted workspace discovery
- **site**: polish Astro docs site and T4 demo capture workflow
- **site**: add zero-dep site smoke and triage script
- **site**: migrate docs site to Astro and render docs Markdown
- **perf**: add benchmarks, search fast path and recovery tests
- **cli**: add opt-in assisted workspace discovery
- **tui**: add bubbles/v2/table ADR and project overview views
- **tui**: add synthetic demo harness and site TUI docs
- **tui**: add Huh onboarding wizard and sanitized --debug logging
- **tui**: apply Lore terminal theme and add Charm adoption plan
- **cli**: add Charm TUI companion and document/ADR CLI commands
- **adr**: support flat decision directories with null bucketSize
- **registry**: add project remove and validated lore edit
- **docs**: record MVP 6A reads and add five-page documentation site
- **lore**: enable self-registration and record live OpenCode reads
- **opencode**: enable experimental global plugin installation
- **opencode**: prepare standalone plugin and CLI trials
- **opencode**: pin workspace bindings and guard session access
- **cli**: add read-only document search and reading
- **registry**: support atomic multi-repository project onboarding
- **cli**: add per-user installation and onboarding
- **registry**: add optional global discovery preference
- **clients**: add read-only VS Code registration diagnostics
- **clients**: add read-only Cursor registration diagnostics
- **clients**: add read-only Antigravity registration diagnostics
- **clients**: add read-only Claude Code registration diagnostics
- **clients**: add read-only Codex registration diagnostics
- **clients**: add location-aware OpenCode V2 adapter preview
- **workspace**: resolve registered projects from trusted workspace paths
- **registry**: add developer-owned project registry and named probes
- **cli**: add Lore diagnostics and OpenCode registration inspection
- **mcp**: implement project-bound stdio MCP server
- **core**: implement project-bound Markdown document engine

### Fix

- **telemetry**: enable product analytics by default with opt-out
- **ci**: report dry-run checks on all branches and code on main
- **ci**: verify Pages and Docker builds during release dry runs
- **demos**: replace invalid doctor tape flag and expand audit coverage
- **clients**: omit ephemeral st_dev from persisted ownership receipts
- **cli**: lazy-load TUI resolver and make CI container job manual

### Refactor

- **tui**: split oversized TUI model and argument test files
- **scripts**: organize CI, release, docs, and container scripts
- **tui**: modularize oversized Go UI and MCP client files
- **site**: modularize global.css into ordered partials
