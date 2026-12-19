# Lore documentation site

Astro static documentation site for Lore (`@staleco/lore-site`), built in the **Illuminated
Twilight** design system and rendering the repository's Markdown documentation from
[`../docs/`](../docs/README.md).

## Commands

Run from the repository root:

```sh
pnpm run docs:dev      # Start local Astro dev server
pnpm run docs:build    # Build static output into site/dist/
pnpm run docs:preview  # Preview the built static output locally
pnpm run docs:smoke    # Run local HTTP/HTML smoke checks on site/dist/
```

Set `ASTRO_BASE=/lore` when building for a project subpath on GitHub Pages, then verify subpath
links and assets with `node scripts/docs/smoke-site.ts --dist site/dist --base /lore`. For
post-deploy checks against a live URL, pass `--url <https-url> --format markdown`.
