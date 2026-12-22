# Install Lore from npm on macOS

**Local packaging implemented · [ADR 0020](../decisions/0020-npm-distribution.md) accepted.** Use
the [checkout installer](../reference/cli.md#cli-setup) today. The npm tarball targets Intel macOS
and still needs native installation tests. Public npm distribution is pending. The installed CLI and
stdio MCP server need Node.js 24 and npm, without a clone, pnpm, Go or build tools.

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

- Before publication, confirm control of the npm `@staleco` scope, package name availability, public
  visibility and who can publish. GitHub ownership is not npm authority.
- Start with macOS Intel only. Record native CPU, macOS, Node and npm versions with each test
  result. Determine the supported macOS versions from the tested runtime. Require native Apple
  Silicon evidence before adding `arm64`; a translated Intel process is insufficient. Revisit Linux
  and Windows when maintainers can test installation, filesystem behavior and rollback on each.
- Keep the [workspace checks](../../tests/boundaries/repository.test.ts) and
  [version checks](../../scripts/ci/check-hygiene.ts) in force. No version bump or registry
  credentials are needed for a local prototype.

## 2. Produce a reviewable tarball

From a trusted checkout with the [pinned toolchain](../../CONTRIBUTING.md#local-setup), installed
development dependencies and npm on `PATH`, run:

```sh
pnpm package:npm
```

The [packaging script](../../scripts/release/package-npm.ts) prints a JSON summary with `path`,
`size` in bytes and `integrity` (SHA-512). Each successful run leaves one `.tgz` in a new private
temporary directory. Keep the summary with the artifact. The command accepts no arguments (exit `2`
on misuse). On failure (exit `1`), check `pnpm typecheck --project tsconfig.npm.json`, npm
availability and temporary storage. Discard incomplete outputs and retry in a fresh directory.

The [distribution compiler configuration](../../tsconfig.npm.json) starts from the two entrypoints
and rewrites relative TypeScript imports to JavaScript. The checkout still uses native TypeScript.
The [staging code](../../scripts/release/npmPackage.ts) copies only emitted runtime JavaScript, the
[package README](../../scripts/release/npm-readme.md), `LICENSE` and `NOTICE`. It generates a new
ESM manifest from the private root package, with `os: darwin`, `cpu: x64`, no dependencies or
lifecycle hooks, and executable `lore` and `lore-mcp` commands. Both read the staged version.

`npm pack` runs offline with scripts disabled and an isolated home and cache. The script compares
npm's archive inventory with the staged paths, sizes and modes, then verifies the archive digest
before returning the tarball. [Unit tests](../../tests/ci/npm-package.test.ts) use synthetic
compiler and npm output. They do not establish that an installed artifact works.

The [runtime layout](../../src/runtime.ts) selects the MCP server beside the installed CLI. The
package supports registration inspection but leaves the optional [TUI](charm-tui.md) and managed
OpenCode plugin to the owning checkout. A `lore-mcp` command found by name is a candidate only:
diagnostics require a direct Node launch of this installation's exact entrypoint to confirm a
registration.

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
