---
number: '0020'
title: macOS distribution of the Lore CLI and MCP server through npm
date: '2026-12-21'
status: proposed
---

# macOS distribution of the Lore CLI and MCP server through npm

## Context

The [checkout installer](../reference/cli.md#cli-setup) links the user's command to a working tree.
Moving that tree breaks the link, and uncommitted changes affect the next launch. Developers want to
install a specific version without maintaining a clone or installing build tools.

[ADR 0007](0007-releases.md) requires a separate distribution decision. The Apache-2.0 license under
[ADR 0012](0012-open-core-licensing.md) permits redistribution but does not establish npm scope
ownership or release readiness. This proposal is pending maintainer acceptance.

## Proposal

Produce a standalone, public `@staleco/lore` npm tarball from a reviewed release tag. Keep all
workspace manifests private, including the root [manifest](../../package.json), which remains the
version source. Only the generated distribution manifest may be publishable. Give npm ownership of
its executable links. Never run the checkout installer, initialize projects or configure clients as
an install hook.

Target macOS alone (`"os": ["darwin"]`), initially Intel (`"cpu": ["x64"]`) after native package
verification. Add `arm64` only after the same checks run natively on Apple Silicon. Linux and
Windows lack device testing. CI jobs, container images and cross-compilation are separate from
support for an installed developer command.

Keep [ADR 0003](0003-runtime.md) for source execution. Make a distribution-only exception for
compilation: Node.js 24 does not strip TypeScript in `node_modules`. Emit ESM JavaScript using the
pinned TypeScript compiler, with no runtime dependencies. Include the `lore` command and a
`lore-mcp` executable for the same stdio server. Both must resolve packaged modules relative to
their installation and report the same version. Keep the [optional TUI](0014-charm-tui-package.md)
separate.

## Alternatives

- **Publish the checkout directly:** would weaken private workspace safeguards, risk shipping
  unrelated files and leave a TypeScript executable that fails under `node_modules`.
- **Install a loader or compile after installation:** adds runtime dependencies or a build step on
  the user's machine. A precompiled artifact can be tested as installed before publication.
- **Keep checkout-only installation:** remains useful for contributors and rollback, but requires a
  stable clone. The [container proposal](0013-container-distribution.md) also requires explicit
  mounts for local files.

## Consequences

The release process must test two layouts and check generated entrypoints for stale source paths.
The [distribution plan](../plans/npm-distribution.md) requires a tarball inventory, isolated macOS
installation, read-only CLI and MCP checks, upgrade and removal evidence, and an explicit release
decision. Preserve the [ownership contract](0004-ownership.md) and existing registry format.
Publishing a package does not certify a client or migrate a workstation registration.
