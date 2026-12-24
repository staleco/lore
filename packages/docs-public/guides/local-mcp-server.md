# Connect Lore to your AI assistant

MCP (Model Context Protocol) lets an assistant ask Lore to search and read your project's Markdown.
For example, you can ask about an API decision while working in the frontend repository. Lore reads
the shared documentation even if the frontend has no `docs/` folder.

**Your client starts Lore for you.** A local connection uses the server's input and output directly
(stdio). You don't need a URL, a port, a second Terminal window running a server, or handwritten
JSON messages. If you only want to read docs in [Terminal](browse-and-read-docs.md), you can skip
MCP entirely.

## 1. Check the two projects first

Use the [macOS setup](../reference/cli.md#cli-setup) and [two-project example](manage-projects.md).
Both documentation owners have a `docs/hello.md` file. Each has a different first line.

```sh
lore status --workspace "$HOME/Code/project-1/frontend"
lore read hello.md --workspace "$HOME/Code/project-1/frontend"
lore status --workspace "$HOME/Code/project-2/api"
lore read hello.md --workspace "$HOME/Code/project-2/api"
```

Expect five read-only tools in each status report. The first read should print
`Hello from Project 1` and the second `Hello from Project 2`.
[Fix a missing or incorrect link](workspace-selection.md#resolve-a-failure) before configuring a
client. These commands check Lore independently of your assistant.

```text
Client window A: project-1/frontend  →  Lore server A  →  project-1/documentation/docs/
Client window B: project-2/api       →  Lore server B  →  project-2/documentation/docs/
```

Both servers look up their own `--workspace` in your private `projects.json`. Each serves only one
project for its lifetime. `--project` is a CLI selector, not a server option.

## 2. Choose how the client starts Lore

- **OpenCode V2 (checkout only):** the
  [experimental read-only plugin](#automatic-selection-in-opencode-v2) supplies the folder
  automatically. Use this route on its own.
- **Manual configuration:** supply a fixed workspace in a client launch definition. The
  [example below](#manual-configuration-on-macos) uses separate files for two projects.

No client has [verified support](../reference/client-compatibility.md) yet. Lore can inspect
registrations for all six clients. Only OpenCode has a Lore installer. Use synthetic documents for
these examples: clients may save conversations or send tool results to a model provider. Live client
exercises require [separate authorization](../../../docs/plans/client-verification.md).

### Automatic selection in OpenCode V2

The plugin works across all eligible linked folders, including ones you link later. Preview the
change with `lore install opencode`. Follow the
[installation and recovery guide](opencode-adapter.md) to review the account-wide scope and apply it
once. You don't need a second static MCP entry.

With the plugin installed, open the frontend and API in separate OpenCode terminals. For example,
from the frontend folder run `opencode`. Check `/mcps` for one connected `lore_…` server, then use
`/new` there. Repeat in the API folder. Continue to [verify the reads](#3-verify-the-connection).

### Manual configuration on macOS

**npm:** set the client's command to the absolute path from `command -v lore-mcp`. Pass the
arguments after the command separately. For example, the equivalent shell launch is:

```sh
lore-mcp --workspace "$HOME/Code/project-1/frontend" --read-only
```

The client needs Node.js 24 on its `PATH`. The server waits silently for input. Use
`lore doctor --workspace "$HOME/Code/project-1/frontend"` for a terminal check instead.

**Registration inspection:** a `lore-mcp` launcher can show `unknown` because Lore checks for a
direct Node launch of its own server. For the two example files below, find the Node executable,
server script and home folder. With npm, run:

```sh
node -p 'process.execPath'
node -p 'require("node:fs").realpathSync(process.argv[1])' "$(command -v lore-mcp)"
echo "$HOME"
```

The second result should end in `src/mcp/server.js`. For a **source checkout**, run these commands
from the Lore root instead:

```sh
node -p 'process.execPath'
node -p 'require("node:fs").realpathSync("src/mcp/server.ts")'
echo "$HOME"
```

The first path runs Node. The second points to Lore's MCP server, not the `lore` CLI. Replace
`/example/bin/node` and `/example-user/Code/lore/src/mcp/server.ts` below with those two results.
Replace `/example-user` in the workspace with your home path. Use literal absolute paths in JSON;
the shell doesn't expand `~`, `$HOME` or `$PWD` there.

#### Two standalone Claude Code files

Create a private example folder outside your checkouts. For a new folder, run:

```sh
mkdir -m 700 "$HOME/lore-mcp-examples"
```

If the folder exists, inspect it before continuing. Use a plain-text editor to create the two new
files below. Keep existing settings intact. These are separate launch definitions, not entries to
combine in a global file. They do not replace `~/.config/lore/projects.json`.

**`~/lore-mcp-examples/project-1.json`**

```json
{
	"mcpServers": {
		"lore": {
			"command": "/example/bin/node",
			"args": [
				"/example-user/Code/lore/src/mcp/server.ts",
				"--workspace",
				"/example-user/Code/project-1/frontend",
				"--read-only"
			]
		}
	}
}
```

**`~/lore-mcp-examples/project-2.json`**

```json
{
	"mcpServers": {
		"lore": {
			"command": "/example/bin/node",
			"args": [
				"/example-user/Code/lore/src/mcp/server.ts",
				"--workspace",
				"/example-user/Code/project-2/api",
				"--read-only"
			]
		}
	}
}
```

Check each file against its intended folder. This does not start Claude Code:

```sh
lore status --platform claude-code --server lore \
  --client-config "$HOME/lore-mcp-examples/project-1.json" \
  --workspace "$HOME/Code/project-1/frontend"
lore status --platform claude-code --server lore \
  --client-config "$HOME/lore-mcp-examples/project-2.json" \
  --workspace "$HOME/Code/project-2/api"
```

Look for `configured`, `read-only` and `same arguments`. The connection can still be `unknown`.
`--client-config` tells Lore which file to **inspect**. Claude Code's `--mcp-config` tells the
client which file to **load**. For a separately authorized session with a version supporting these
flags, start a fresh client in each folder, one command per terminal:

```sh
cd "$HOME/Code/project-1/frontend" &&
  claude --strict-mcp-config --mcp-config "$HOME/lore-mcp-examples/project-1.json"
```

```sh
cd "$HOME/Code/project-2/api" &&
  claude --strict-mcp-config --mcp-config "$HOME/lore-mcp-examples/project-2.json"
```

Check `/mcp` in each session. Confirm the intended server and watch for conflicting settings. The
[scope and restart behavior](../reference/client-compatibility.md#claude-code-installation-prerequisites)
are unverified. Opening another folder does **not** change a hardcoded workspace. To switch, end the
old session and start a new one with the matching file. To stop using the example, close those
sessions and omit the extra flags on the next launch.

#### Where other clients look

These are locations and formats for inspection. Keep machine-specific paths out of shared
repositories. A personal, always-on entry pointing at Project 1 could make those docs available in
Project 2. Avoid using it for automatic selection.

| Client                                     | Configuration or evidence                                                                                | Check inside the client   |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------- | ------------------------- |
| [OpenCode V2](../reference/opencode.md)    | Plugin: `<config-base>/opencode/plugins/lore.ts`; static entries use `mcp.servers` in `opencode.json(c)` | `/mcps`                   |
| [Claude Code](../reference/claude-code.md) | Standalone `--mcp-config` file or `.mcp.json`, with `mcpServers`                                         | `/mcp`                    |
| [Cursor](../reference/cursor.md)           | `.cursor/mcp.json` or `~/.cursor/mcp.json`, with `mcpServers`                                            | **Customize → MCPs**      |
| [Antigravity](../reference/antigravity.md) | `.agents/mcp_config.json` or `~/.gemini/config/mcp_config.json`, with `mcpServers` and no `type` field   | **MCP Servers** or `/mcp` |
| [VS Code](../reference/vscode.md)          | `.vscode/mcp.json` or profile `mcp.json` uses `servers`; portable `.mcp.json` uses `mcpServers`          | **MCP: List Servers**     |
| [Codex CLI](../reference/codex.md)         | Lore inspects `codex mcp get lore --json` via stdin, not a configuration file                            | `/mcp`                    |

The OpenCode configuration base is `$XDG_CONFIG_HOME` when set, otherwise `~/.config`.

Use the linked client reference for its exact format and inspection command. After a manual launch
change, stop the old server, reopen the intended workspace and start a fresh connection and
conversation. Confirm the client uses the same Node executable and configuration home as Terminal.

## 3. Verify the connection

In a fresh conversation in each workspace, ask:

> Use only Lore's MCP tools. Search for `hello.md`, read the matching document and quote its first
> line. Cite the path. If Lore is unavailable, stop.

Inspect the tool calls. Look for `search_docs` followed by `read_doc` on the same Lore server. The
path should be `hello.md`, relative to the documentation root. Compare the returned text:

| Workspace supplied to Lore                                | Expected first line    |
| --------------------------------------------------------- | ---------------------- |
| `~/Code/project-1/frontend` or `~/Code/project-1/backend` | `Hello from Project 1` |
| `~/Code/project-2/website` or `~/Code/project-2/api`      | `Hello from Project 2` |

A correct guess or a shell read doesn't prove the MCP connection worked. If a tool returns the other
project's content, stop using that session. Check the launch path and the registry before starting a
fresh conversation. Don't move, fork or resume an old chat in another project:
[conversation history](opencode-adapter.md#keep-projects-separate) can follow it.

## 4. Ask about your project

Once the selected docs contain more than the sample file, try:

- **Onboarding:** “Use Lore to find the setup guide. What do I need before running the app?”
- **Search:** “Search Lore for retry limits. Cite the matching documents and line numbers.”
- **Decisions:** “Use Lore to list accepted decisions about authentication. Read the latest one and
  summarize the trade-offs.”
- **Review:** “Compare this proposed change with the conventions in Lore. Cite any conflicting
  decisions and flag missing evidence.” Include the proposed change in your message.

## Troubleshoot the connection

- **No server in the client:** check which file or plugin the client actually loaded, its scope and
  whether it is enabled. For OpenCode, see [plugin checks](opencode-adapter.md#check-evidence).
- **Server exits immediately:** check both executable paths, the workspace and `XDG_CONFIG_HOME`.
  Run `lore status --workspace "$PWD"` from the intended linked folder.
- **Connected but no `hello.md`:** check `lore list --workspace "$PWD"`, the owner's `docs/`
  directory and policy exclusions. Pass `hello.md`, not `docs/hello.md`.
- **Only five tools:** this is the read-only default. The OpenCode plugin stays read-only.
- **Blank terminal after starting Node yourself:** the server is waiting for protocol input. Press
  Ctrl-D on an empty line to exit. A separately opened client won't attach to that process.

## Advanced: test the server without a client

The rest of this guide is for testing the protocol directly. With npm, replace
`node src/mcp/server.ts` with `lore-mcp`. For automated setup and cleanup from a checkout, follow
[local setup](../../../CONTRIBUTING.md#local-setup) and run `pnpm test:integration`.

### Prepare a read-only project

Use [Project 1's policy and sample file](registry-design.md#create-the-project-files). A direct
`--config` launch reads the policy without consulting the registry. From the Lore checkout:

```sh
node src/mcp/server.ts --config "$HOME/Code/project-1/documentation/lore.config.json"
```

The server waits silently for input. A client launching from another directory should also use an
absolute path to [`server.ts`](../../../src/mcp/server.ts).

| Option             | Meaning                                                                                  |
| ------------------ | ---------------------------------------------------------------------------------------- |
| `--config PATH`    | Absolute path to a JSON policy outside the documentation tree.                           |
| `--workspace PATH` | Absolute directory in a linked checkout.                                                 |
| `--root PATH`      | Optional absolute directory that must resolve to the policy's root. Requires `--config`. |
| `--read-only`      | Explicitly select the default access mode.                                               |
| `--read-write`     | Enable `edit_doc` and `write_doc` for this process.                                      |

Choose exactly one of `--config` and `--workspace`, and at most one access flag. Unknown or
duplicate options and conflicting roots fail startup. For
[workspace launches](workspace-selection.md), `--read-write` also requires a writable registration.

The OpenCode preview adds
[`--expect-binding VALUE`](../reference/mcp-compatibility.md#session-and-transport) to an explicit
read-only workspace launch. Leave it out for manual startup. If a retry fails after relinking, check
`lore status --workspace PATH` and retire the old registration before fresh setup. Never remove the
check from an adapter command to force a retry.

### Exchange messages

Send one JSON object per line on stdin, waiting for the initialization result before continuing:

```text
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"example","version":"1"}}}
```

Expect `result.serverInfo.name` to be `lore`, with the [package version](../../../package.json).
Instructions should say `read-only` and show `root (1)` if `hello.md` is the only root document.
Then send:

```text
{"jsonrpc":"2.0","method":"notifications/initialized"}
{"jsonrpc":"2.0","id":2,"method":"tools/list"}
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"read_doc","arguments":{"path":"hello.md","endLine":1}}}
```

The notification has no response. Request `2` lists five tools. For `3`, parse
`result.content[0].text` as JSON: `path` is `hello.md` and `content` is `Hello from Project 1`
(`Hello from Project 2` for the second workspace). Close stdin with Ctrl-D on an empty terminal
line. A clean EOF exits with status `0`.

### Troubleshooting and writes

- Startup failure exits with status `1` and a short stderr diagnostic. Verify the policy location,
  its JSON and its `docsRoot` relative to the policy file. Check any `--root` assertion and restart.
- For a tool response with `isError: true`, read the text as a message. Check the
  [tool contract](../reference/mcp-compatibility.md) and the effective mode before retrying.
- For authorized changes, restart with `--read-write`. Writes affect the selected project's Markdown
  directly. Review edits there. Omitting the flag on the next launch restores read-only access; it
  does not undo changes.

### Run the automated dual-consent write check

To verify default read-only denial alongside dual-consent `write_doc`, `edit_doc`, `replaceAll` and
overwrite protection without pasting JSON by hand, run the self-contained synthetic runner from the
Lore checkout root:

```sh
node tests/verification/mcp/dualConsentWrite.ts --synthetic
```

It creates a disposable synthetic registry and checkout under the system temporary directory, leaves
real registries and documents untouched, prints one sanitized JSON pass/fail report and removes its
temporary files on exit.

This exercise verifies a local process. Client registration and adoption follow the
[separate pilot sequence](../../../docs/plans/roadmap.md#adoption-and-rollback).
