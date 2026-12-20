export const HELP = `Usage: lore version [--json] | --version [--json]
       lore init
       lore edit
       lore discovery [--json] | lore discovery set explicit|assisted
       lore discover --workspace PATH [--prompt] [--id ID]
       lore project add ID --config PATH [--root PATH] [--repo PATH]... [--read-write]
       lore project list [--json]
       lore project show ID [--json]
       lore project remove ID [--unlink]
       lore link ID --repo PATH [--repo PATH]...
       lore unlink --repo PATH
       lore search QUERY (--workspace PATH | --project ID) [--json]
       lore read DOCUMENT (--workspace PATH | --project ID) [--json]
       lore list [--category NAME] [--status VALUE] [--limit N] (--workspace PATH | --project ID) [--json]
       lore adr list [--status VALUE] [--limit N] (--workspace PATH | --project ID) [--json]
       lore adr read NUMBER (--workspace PATH | --project ID) [--json]
       lore adr next (--workspace PATH | --project ID) [--json]
       lore adr template TITLE [--slug SLUG] [--status VALUE] (--workspace PATH | --project ID) [--json]
       lore docs check (--workspace PATH | --project ID | --config PATH [--root PATH]) [--errors-only] [--json]
       lore policy template [--docs-root PATH] [--flat | --bucket-size N] [--json]
       lore policy check --config PATH [--root PATH] [--json]
       lore skill list [--json]
       lore skill show (onboard | learn | review) [--focus TEXT] [--workspace PATH | --project ID] [--json]
       lore skill template (onboard | learn | review) [--format agent-skill|slash-command|vscode-prompt] [--workspace PATH | --project ID] [--json]
       lore skill progress show (--workspace PATH | --project ID) [--json]
       lore skill progress record TOPIC [--status in-progress|completed|skipped] [--notes TEXT] (--workspace PATH | --project ID)
       lore skill progress remove TOPIC (--workspace PATH | --project ID)
       lore skill progress clear [--apply] (--workspace PATH | --project ID)
       lore tui [--debug] (--workspace PATH | --project ID | --config PATH [--root PATH])
       lore tui onboard [--workspace PATH] [--debug]
       lore install opencode [--experimental] [--apply]
       lore restore opencode [--apply]
       lore status [options] [--json]
       lore doctor [options] [--json]
       lore completion (zsh | bash | fish)
       lore --help

Diagnostic options:
  --project ID              Probe a registered project (status only)
  --workspace PATH          Resolve a linked workspace and probe it (status only)
  --config PATH             Probe this explicit project policy read-only
  --root PATH               Assert the documentation root (requires --config)
  --platform opencode       Inspect OpenCode V2 global registration
  --platform claude-code    Inspect a Claude Code MCP file (requires --client-config)
  --platform antigravity    Inspect Antigravity mcp_config.json (requires --client-config)
  --platform cursor         Inspect Cursor mcp.json (requires --client-config)
  --platform vscode         Inspect a VS Code MCP file (requires --client-config)
  --client-config PATH      Inspect one JSON file (JSONC for OpenCode or VS Code editor files)
  --server NAME             Select a registration or check the supplied Codex name
  --client-status-stdin     Read one Claude Code system/init or OpenCode GET /api/mcp
                            snapshot through EOF
  --platform codex          Inspect one supplied Codex registration (requires flag below)
  --client-registration-stdin
                            Read codex mcp get NAME --json through EOF (Codex only)
  --json                    Emit one unstyled UTF-8 JSON diagnostic report on stdout

Search, list or read Markdown and ADRs in one linked workspace or registered project (read-only).
DOCUMENT is relative to the documentation root. All other paths must be absolute.
Client options require the corresponding --platform.
Choose at most one of --workspace, --project and --config. Probes are always read-only.
Projects default to read-only. Unlink removes only the repository mapping.
Remove a project with project remove (pass --unlink to drop its repository links too).
Edit opens projects.json in VISUAL or EDITOR and validates before saving atomically.
Assisted discovery is opt-in (lore discovery set assisted); discover previews read-only unless --prompt is confirmed in a TTY.
Repeat --repo on project add or link to save all requested mappings together.
Pass --json on supported read-only commands for unstyled UTF-8 JSON stdout (empty stdout on exit 1/2).
OpenCode installation and restoration preview by default.
Install the unverified global read-only plugin with --experimental --apply.
Restore with --apply to remove only an unchanged, owned adapter.`;
