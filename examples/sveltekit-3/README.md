# BraceML + SvelteKit 3 example

The app in [examples/sveltekit](../sveltekit), on SvelteKit 3. It needs Node 22.17 or later.

From the repo root:

```sh
pnpm install
pnpm build                                     # builds @braceml/* packages
pnpm --filter braceml-example-sveltekit-3 dev
```

See `vite.config.ts` for the setup and `src/routes/+page.svelte` for BraceML in use.
