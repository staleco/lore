# Changelog

Generated from Conventional Commits on version bumps via Commitizen ([`.cz.toml`](.cz.toml)).

## v0.1.0 (2026-12-20)

### Feat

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

- **clients**: omit ephemeral st_dev from persisted ownership receipts
- **cli**: lazy-load TUI resolver and make CI container job manual

### Refactor

- **scripts**: organize CI, release, docs, and container scripts
- **tui**: modularize oversized Go UI and MCP client files
- **site**: modularize global.css into ordered partials
