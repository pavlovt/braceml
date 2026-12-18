---
'@braceml/convert': patch
---
`{#await p then v}` becomes `await p then v { }` when `braceml migrate` converts a Svelte file, not an empty pending block that Svelte warns about.
