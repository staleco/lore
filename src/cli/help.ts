export const HELP = `Usage: lore version | --version
       lore init
       lore edit
       lore project add ID --config PATH [--root PATH] [--repo PATH]... [--read-write]
       lore project list
       lore project show ID
       lore project remove ID [--unlink]
       lore link ID --repo PATH [--repo PATH]...
       lore unlink --repo PATH
       lore search QUERY --workspace PATH
       lore read DOCUMENT --workspace PATH
       lore install opencode [--experimental] [--apply]
       lore restore opencode [--apply]
       lore status [options]
       lore doctor [options]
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

Search paths and text, or read Markdown, in one linked workspace (read-only).
DOCUMENT is relative to the documentation root. All other paths must be absolute.
Client options require the corresponding --platform.
Choose at most one of --workspace, --project and --config. Probes are always read-only.
Projects default to read-only. Unlink removes only the repository mapping.
Remove a project with project remove (pass --unlink to drop its repository links too).
Edit opens projects.json in VISUAL or EDITOR and validates before saving atomically.
Repeat --repo on project add or link to save all requested mappings together.
OpenCode installation and restoration preview by default.
Install the unverified global read-only plugin with --experimental --apply.
Restore with --apply to remove only an unchanged, owned adapter.`;
