---
'@braceml/cli': patch
---
`braceml check` finds `$app/env/private` and `$app/env/public` on SvelteKit 3 with svelte-check 4.8, by copying the `env.d.ts` that `svelte-kit sync` wrote into its copy of the project.
