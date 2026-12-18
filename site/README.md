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
```

Set `ASTRO_BASE=/lore` when building for a project subpath on GitHub Pages.
