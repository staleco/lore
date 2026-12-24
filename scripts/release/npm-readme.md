# Lore

Lore lets you search and read project Markdown from the terminal or a local MCP client. Documents
stay in their repositories. A private registry links other checkouts to the same documentation.

**Analytics are on by default when a project token is available.** To
[opt out](#optional-product-analytics) before your first command, run `export POSTHOG_TELEMETRY=0`.

## Install or upgrade

Use **Intel macOS** with Node.js 24 and npm. Check `command -v lore` and `command -v lore-mcp`
before installing. If a checkout or another tool owns either command, resolve that conflict with its
original installer first. For a published release, run:

```sh
npm install -g @staleco/lore
command -v lore
command -v lore-mcp
lore version
```

Both paths should be under `$(npm prefix -g)/bin`. If a command is missing, check that directory on
your `PATH` and confirm your active Node version. Repeat the install to upgrade, or use
`npm install -g @staleco/lore@VERSION` with a compatible published version. For local testing, use
`npm install -g --offline --ignore-scripts /absolute/path/to/package.tgz` with a trusted tarball
instead. Neither command needs a source checkout, pnpm or Go. Installation does not register
projects or configure clients.

## Set up a project

In the directory that owns your documentation, run:

```sh
lore init
lore policy check --config "$PWD/lore.config.json"
```

`lore init` sets up your private registry and creates a missing `lore.config.json` and default
`docs/` directory. It preserves existing files. Review `excludedPaths` before granting access: the
starter has no exclusions. Put Markdown files in `docs/`, then register the project read-only:

```sh
lore project add atlas --config "$PWD/lore.config.json" --repo "$PWD"
lore list --workspace "$PWD"
lore status --workspace "$PWD"
```

Replace `atlas` with your project ID. Run `lore help` for more commands. The optional TUI and
OpenCode plugin installation and removal require a Lore checkout.

## Use MCP

Configure a stdio client to launch `lore-mcp` with `--workspace` and the absolute path of a linked
checkout, or `--config` and the absolute path of a policy. Supply one selector. For example:

```sh
lore-mcp --config /example/atlas/lore.config.json --read-only
```

The server waits for JSON-RPC messages on stdin. If your client can't find it, use the absolute path
from `command -v lore-mcp` and make sure the client can find Node.js 24. Registration inspection can
report `unknown` for this launcher. To check the binding from the terminal instead, run
`lore doctor --config /example/atlas/lore.config.json`. The probe uses the installed server.

## Optional product analytics

Run `lore telemetry disable` to save an opt-out across sessions. Check `lore telemetry status` or
use `lore telemetry enable` to allow collection again. These commands send no events. Restart
running `lore-mcp` servers after a change. They use the same preference when they share the CLI's
configuration directory.

For one command, run `POSTHOG_TELEMETRY=0 lore skill list`. `POSTHOG_TELEMETRY=1` overrides a saved
opt-out. `DO_NOT_TRACK=1` always disables collection.

An npm release can include a public PostHog project token. `POSTHOG_PROJECT_TOKEN` supplies or
overrides it. Without a valid token, Lore sends nothing. Events include command or tool names,
outcomes, timings and a random per-process ID. They exclude document contents, paths and raw
arguments. PostHog receives the connection's source IP. Lore's PostHog project discards it before
storing new events. If you use another project's token, its IP settings apply.

## Remove

Run `npm uninstall -g @staleco/lore` with the same npm prefix. This removes the npm commands and
leaves your registry, documentation and project policies in place.
