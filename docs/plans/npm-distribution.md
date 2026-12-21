# Install Lore from npm on macOS

**Proposed · [ADR 0020](../decisions/0020-npm-distribution.md).** Use the
[local checkout installer](../reference/cli.md#cli-setup) today. The target is a versioned CLI and
stdio MCP server for developers with Node.js 24 and npm. No clone, pnpm, Go or build tools should be
needed on the user's machine.

## Intended first run

Illustrative commands for a future published package:

```sh
npm install -g @staleco/lore
lore version
cd /example/atlas
lore init
lore policy check --config "$PWD/lore.config.json"
lore project add atlas --config "$PWD/lore.config.json" --repo "$PWD"
lore list --workspace "$PWD"
```

Review `excludedPaths` before registration. Installation alone creates no policy, registry, links to
projects or client settings. See
[project initialization](../reference/cli.md#project-initialization) for the distinction between
`init` and `init --registry-only`.

## 1. Confirm the release boundary

- Obtain maintainer acceptance of ADR 0020. Confirm control of the npm `@staleco` scope, package
  name availability, public visibility and who can publish. GitHub ownership is not npm authority.
- Start with macOS Intel only. Record native CPU, macOS, Node and npm versions with each test
  result. Determine the supported macOS versions from the tested runtime. Require native Apple
  Silicon evidence before adding `arm64`; a translated Intel process is insufficient. Revisit Linux
  and Windows when maintainers can test installation, filesystem behavior and rollback on each.
- Keep the [workspace checks](../../tests/boundaries/repository.test.ts) and
  [version checks](../../scripts/ci/check-hygiene.ts) in force. No version bump or registry
  credentials are needed for a local prototype.

## 2. Produce a reviewable tarball

Add a distribution-only TypeScript configuration and a staging script under `scripts/release/`.
Start with a fresh directory, compile runtime modules only, rewrite relative `.ts` imports to `.js`
and preserve the source layout under `src/`. Keep the developer `tsconfig.json` on `noEmit`.
Generate a minimal manifest from the root name, version, license and Node 24 engine range. Proposed
additional fields:

```json
{
	"type": "module",
	"os": ["darwin"],
	"cpu": ["x64"],
	"bin": {
		"lore": "./src/cli/main.js",
		"lore-mcp": "./src/mcp/server.js"
	}
}
```

Require executable files with Node shebangs. Check that [version lookup](../../src/version.ts) uses
the staged manifest. Compiler import rewriting does not fix strings used to locate child processes
or generated plugins. Review [diagnostics](../../src/diagnostics/installation.ts),
[TUI launch](../../src/cli/tui.ts) and [adapter generation](../../src/clients/opencode/artifact.ts)
in both layouts. Disable unsupported packaged integrations with actionable guidance rather than
launching a source checkout by accident. Defer TUI packaging to its [own plan](charm-tui.md).

Pack only the staging directory. Compare the actual tarball inventory with an allowlist: generated
manifest, runtime JavaScript, standalone installation README, `LICENSE` and `NOTICE`. Reject
unexpected files, links, tests, source maps, local policies, secrets, site content, developer
scripts, runtime dependencies and lifecycle hooks. Record the artifact digest and size.

## 3. Verify the installed artifact

Add a bounded package smoke runner and installation tests using disposable homes, npm prefixes,
caches and synthetic projects. Run on each target Mac without network access to the registry.

1. Install the local tarball globally into the isolated prefix with scripts disabled. Resolve `lore`
   and `lore-mcp` from that prefix outside the checkout. Verify help, version, doctor and the
   absence of project or registry writes before initialization.
2. Exercise the first run above, repeat `init` and check a second project with different exclusions.
   Verify byte preservation, read-only access, correct project selection, and denial for unlinked
   workspaces. Test paths containing spaces, unsafe links and restricted permissions.
3. Start the packaged server with an explicit binding. Verify the
   [MCP contract](../reference/mcp-compatibility.md), matching identity, clean protocol stdout and
   denial without a binding. Confirm the CLI's probe also launches the installed server. Test the
   missing TUI path without installing Go or starting a client.
4. Check manifest platform restrictions and rejection of unsupported targets. Test upgrades,
   downgrades and removal in the same prefix. Preserve the registry, progress, project policies,
   documents, unrelated commands and client configuration. Stop on any unexpected write, stale
   checkout dependency or version mismatch.

## 4. Publish and recover

Plan a separate manual, dry-run-by-default npm workflow alongside the
[GitHub release workflow](../../.github/workflows/release.yml). Require a reviewed release tag,
matching version, frozen install, `pnpm check`, pinned actions and passing package checks. Use a
protected publish job with npm trusted publishing and provenance. Verify the digest and publish the
exact tested tarball with public access only after explicit authorization. A GitHub release alone
must not publish to npm.

Document `command -v lore` and `lore version` checks for users switching from checkout links.
Resolve conflicts using the original installer's documented removal procedure. Rebuild any old
onboarding wizard before switching. Never replace an unrelated executable or silently redirect
client registrations.

For rollback, install a known-good version with `npm install -g @staleco/lore@VERSION` after
checking [registry compatibility](../reference/registry.md). If no prior package exists, remove the
npm command with `npm uninstall -g @staleco/lore` and restore the trusted checkout command. Recheck
the resolved path, version and read-only binding. Keep user data in place. Treat any registry-side
corrective release or deprecation as a separate maintainer action.
