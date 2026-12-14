export const HELP = `Usage: lore version | --version
       lore status [options]
       lore doctor [options]
       lore --help

  --config PATH             Probe this explicit project policy read-only
  --root PATH               Assert the documentation root (requires --config)
  --platform opencode       Inspect OpenCode V2 global registration
  --client-config PATH      Inspect one OpenCode file instead of global settings
  --server NAME             Select one OpenCode registration
  --client-status-stdin     Read an OpenCode GET /api/mcp snapshot through EOF

All paths must be absolute. Client options require --platform opencode.
Only --config starts a probe. Client commands are never executed.`;
