# BraceML islands in Astro

An Astro 7 page with three islands, a Svelte, a Vue and a React counter, each written in BraceML and
hydrated with `client:load`. Islands are compiled by the frameworks' own Vite plugins, so BraceML's
existing integrations apply:

- Svelte: `braceml()` from `@braceml/svelte` in `svelte.config.js`, before `vitePreprocess()`.
- Vue: `braceml()` from `@braceml/vue/vite` in Astro's `vite.plugins`.
- React: `braceml()` from `@braceml/react/vite` in Astro's `vite.plugins`.

```sh
pnpm install
pnpm build
pnpm --filter braceml-example-astro-islands dev
```
