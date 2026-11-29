# BraceML blog: Astro

The [Express blog](../express-site) as an Astro 7 site. Every page, layout and component is an
`.astro` file whose markup is a `<template lang="braceml">` block, compiled by the `@braceml/astro`
integration before Astro's compiler sees it. The frontmatter stays TypeScript.

```sh
pnpm install
pnpm build
pnpm --filter braceml-example-astro-site build
```

- The posts are Markdown in a content collection (`src/content.config.ts`).
- `src/layouts/Base.astro` prints the page with `@render children()`, which is Astro's `<slot />`.
- `src/components/LikeButton.svelte` is a Svelte island in BraceML, hydrated with `client:visible`.
