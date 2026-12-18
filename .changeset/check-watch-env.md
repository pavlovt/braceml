---
'@braceml/cli': patch
---
`braceml check --watch` on SvelteKit 3 writes the types of `$app/env/*` again when `src/env.ts` changes.
