# Changelog

## Unreleased

### Added

- [Register Lore itself](README.md#register-lore-itself) with the included `lore.config.json` to
  search and read Markdown under `docs/` from the linked checkout.
- `lore install opencode --experimental --apply` installs the
  [global read-only plugin](docs/guides/opencode-adapter.md) once per account. Installation previews
  by default. Use `lore restore opencode --apply` to remove an unchanged, owned installation. Both
  the
  [first live read](docs/reference/client-compatibility.md#mvp-3n-experimental-global-installation)
  (after `/reload`) and
  [concurrent two-project reads](docs/reference/client-compatibility.md#mvp-6a-concurrent-reads)
  (without reload) succeeded.
- Prepare a
  [temporary OpenCode plugin](docs/guides/opencode-adapter.md#try-a-standalone-conversation) for a
  standalone conversation. Local plugin testing is deferred until after MVP 6.
- [Try two disposable projects](docs/guides/manual-opencode.md) from the checkout without installing
  Lore. The interactive helper prepares read-only fixtures and checks ownership before cleanup.
- The OpenCode preview gives each activation a fresh server name and
  [guards direct reads](docs/plans/opencode-isolation.md#session-isolation) against stale sessions.
  [Plugin snapshot checks](docs/reference/opencode.md#connection-evidence) require the exact
  generated name.
- The OpenCode plugin preview now
  [checks the original workspace binding](docs/plans/opencode-isolation.md#fixed-workspace-bindings)
  on every server start. A retry after relinking fails before Lore sends any project information.
- [Search and read Markdown](docs/reference/cli.md#document-commands) from a linked checkout with
  `lore search QUERY --workspace PATH` and `lore read DOCUMENT --workspace PATH`. Both commands
  respect the project's policy and always run read-only.
- The [Portfolio Review License](LICENSE) explains how visitors may review Lore’s source code and
  documentation.
- A five-page [documentation site](site/index.html) (`Overview`, `Getting Started`,
  `CLI & Registry`, `MCP Contract` and `Client Compatibility`) with Light and Dark modes, copyable
  CLI/MCP snippets and offline-ready static hosting via GitHub Pages.
- `lore project add` and `lore link` accept repeated `--repo PATH` options. Lore saves the entire
  [batch](docs/guides/manage-projects.md) in one registry update. Unlinked workspace diagnostics now
  show how to list projects and link the intended checkout.
- [Per-user CLI setup](docs/reference/cli.md#cli-setup) links `~/.local/bin/lore` to a trusted
  checkout. Preview with `pnpm run install:cli` or `pnpm run uninstall:cli`. Both require `--apply`
  to write. Removal preserves the project registry, documents and client settings.
- `lore init` sets `"discovery": "explicit"` in new registries. Lore also accepts and preserves
  `"assisted"` for future use. Both modes currently require explicit repository links. See
  [compatibility with older versions](docs/reference/registry.md#discovery-preference).
- `lore status` and `lore doctor` accept `--platform vscode --client-config PATH`. They identify
  portable Copilot JSON or editor-managed VS Code JSON/JSONC and compare one literal launch with an
  independent read-only probe. Lore never runs input commands or opens environment files.
- `lore status` and `lore doctor` can inspect one Cursor `mcp.json` with
  `--platform cursor --client-config PATH`. Lore compares literal launch arguments with an
  independent read-only probe. It never expands variables or opens a referenced `envFile`.
- `lore status` and `lore doctor` can inspect one Antigravity `mcp_config.json` with
  `--platform antigravity --client-config PATH`. They report configured or disabled launches
  separately from the read-only probe. Client workspace, tools and connection remain unknown.
- `lore status` and `lore doctor` can inspect one Claude Code MCP JSON file with
  `--platform claude-code --client-config PATH`. Optional `--client-status-stdin` checks a
  `system/init` event by registration name. Project selection stays independent.
- `lore status` and `lore doctor` accept `--platform codex --client-registration-stdin` to inspect
  one Codex CLI registration and compare its launch arguments with an independent read-only probe.
  The active Codex workspace and connection remain unknown.
- Global OpenCode diagnostics report adapter and restoration evidence.
- `lore status --workspace PATH` and MCP startup with `--workspace PATH` select one registered
  project from a checkout or nested directory. Selection respects worktree boundaries and rejects
  ambiguous mappings. Workspace writes require both a writable registration and `--read-write`.
- Developer-owned project registry with `lore init`, `lore project add/list/show`, `lore link` and
  `lore unlink`. `lore status --project ID` rechecks the registered policy and root before probing
  read-only. Includes private storage, conflict detection and recovery guidance.
- `lore version`, `lore status` and `lore doctor` with explicit read-only MCP probes, version and
  access checks, and recovery guidance. `--platform opencode` inspects V2 registrations and can
  report connection evidence from a supplied client snapshot.
- Local stdio MCP server with explicit project binding, five read-only tools by default and two
  additional mutation tools with `--read-write`. Includes live schemas, manifest-derived version,
  bounded request frames and sanitized errors.
- Focused MCP protocol, process, compatibility and isolation checks using disposable projects.
- Internal Markdown engine with explicit policy binding, read-only sessions, live discovery,
  filtered listing, bounded search, line-range reads and project-specific decision numbering.
- Confined document creation, overwrite and exact-match editing, with synthetic isolation and
  competing-writer tests.
- Independent repository foundation for Lore, including architecture decisions, contributor and
  agent guidance, and the implementation roadmap.
- Pinned Node.js and pnpm development tooling, repository boundary tests and Linux/macOS CI.
