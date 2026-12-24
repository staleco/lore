# Install Lore from npm on macOS

**Verified locally on Intel macOS · [ADR 0020](../decisions/0020-npm-distribution.md) accepted.**
The maintainer reported withdrawing `@staleco/lore@0.1.0` after publication. The replacement target
is `0.1.1`. Check the
[withdrawal prerequisites](../guides/github-workflows.md#after-an-npm-withdrawal) before release.
Until a replacement is available, use the
[checkout installer](../../packages/docs-public/reference/cli.md#source-checkout). The standalone
CLI and stdio MCP server need Node.js 24 and npm, without a clone, pnpm, Go or build tools.

## Intended first run

For a published version:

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
[project initialization](../../packages/docs-public/reference/cli.md#project-initialization) for the
distinction between `init` and `init --registry-only`.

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

Local `pnpm package:npm` and `pnpm smoke:npm` runs never embed a token from the shell. The
[Release workflow](../guides/github-workflows.md#publish-the-npm-package) can supply a public
`posthogProjectToken` in the generated manifest. The smoke runner checks the expected token or its
absence on installation, upgrade and downgrade.
[Product analytics](../decisions/0028-product-telemetry.md) default to on with a valid token, so the
runner sets `POSTHOG_TELEMETRY=0` for every smoke command.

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

On a native Intel Mac, use a non-root account and the same prerequisites as for packaging:

```sh
pnpm smoke:npm
```

The [runner](../../scripts/release/npmSmoke/runner.ts) builds a fresh tarball, reports its SHA-512
integrity and installs it globally into a disposable prefix with npm offline and scripts disabled.
It isolates the home, npm configuration and cache. Only Node and the temporary prefix are on the
installed commands' `PATH`. The check removes its temporary tree on success or failure.

1. Verify that npm rejects synthetic packages requiring a different OS or CPU. Check the real
   package's `darwin` and `x64` restrictions, executable links, help, version, doctor and missing
   optional TUI. Installation must leave project files and the Lore registry untouched.
2. Initialize two synthetic projects with different exclusions, repeat `init`, register them and
   check workspace selection. Exercise spaces in paths, denied reads through links, restricted
   permissions and unlinked workspaces.
3. Check the CLI probe and launch `lore-mcp` directly. Verify the
   [MCP contract](../../packages/docs-public/reference/mcp-compatibility.md) for startup, identity,
   protocol framing, read-only discovery, document reads and rejection of both mutations.
4. Install a synthetic higher patch version, reinstall the original and uninstall. Check both
   commands' versions after each install. Compare project files, registry, learning progress,
   unrelated commands and client settings across transitions.

Exit `0` ends with `Result: PASS`. On exit `1`, inspect the failed step, toolchain and temporary
storage permissions before retrying. Exit `2` means unexpected arguments. The runner takes none.

**Native evidence (2026-12-22):** `@staleco/lore@0.0.0` passed on Intel macOS 12.7.6 with Node
24.20.0, pnpm 12.5.1 and npm 11.19.0. The alternate package uses the same code with a different
version. This verifies npm replacement and removal mechanics; compatibility between distinct
releases still needs real release artifacts.

**[Packaged telemetry](../engineering/testing.md#verify-packaged-commands-and-the-tui)
(2026-12-23):** A separate local `0.0.0` candidate passed on Intel macOS 12.7.6 with Node 24.20.0,
pnpm 12.30.1 and npm 11.19.0. The installed `lore` and `lore-mcp` commands used the bundled token
without `POSTHOG_PROJECT_TOKEN`. Both opt-outs suppressed all telemetry requests. This check used
the release packaging helpers directly. Verify the replacement package after publication.

## 4. Publish and recover

[Release](../../.github/workflows/release.yml) owns npm verification, first-time staging and
publication under [proposed ADR 0027](../decisions/0027-release-npm.md). Hosted Intel verification
and staging succeeded for the withdrawn version. Staging required a fresh dispatch from the
protected tag. Confirm registration eligibility again after deletion. Public installation of the
replacement and a subsequent trusted publication still need evidence.

The [smoke export](../../scripts/release/npm-dry-run.ts) retains only the tested tarball after
cleanup. The [Release checkbox](../decisions/0029-automatic-npm-publication.md) opts into npm
delivery. The confirmation code binds the resolved method and digest to the proposed version,
increment and revision. Verify that dry runs still test the package with npm delivery off. With
delivery on, verify that the dry run reports `bootstrap` before registration and `publish` for the
next version after approval. A change of method must invalidate the code before the tag is pushed.

For an authorized live run, [Publish npm package](../../.github/workflows/publish-npm.yml) runs from
the new tag. The [publication checks](../../scripts/release/npm-publication.ts) verify the original
Release run, protected tag, archive and registry state. Verify that a changed registry cannot switch
an authorized delivery or retry to another method. Follow the
[operator guide](../guides/github-workflows.md#publish-the-npm-package) for setup, first-stage
approval and recovery. A local build is optional and never used as a publication input.

After publication, verify the public tarball's integrity and provenance, then test installation in a
disposable prefix on Intel macOS. Follow the [package README](../../scripts/release/npm-readme.md)
to check executable resolution and version. Rebuild any old onboarding wizard before switching.
Never replace an unrelated executable or silently redirect client registrations.

For rollback, install a known-good version with `npm install -g @staleco/lore@VERSION` after
checking [registry compatibility](../../packages/docs-public/reference/registry.md). If no prior
package exists, remove the npm command with `npm uninstall -g @staleco/lore` and restore the trusted
checkout command. Recheck the resolved path, version and read-only binding. Keep user data in place.
Treat any registry-side corrective release or deprecation as a separate maintainer action.
