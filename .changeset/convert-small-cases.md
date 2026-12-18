---
'@braceml/convert': patch
---
`braceml migrate` converts a comment between the branches of a Vue `v-if` chain, a `v-for` on the same element as `v-if`, `v-else-if` or `v-else`, an Angular `@for` with `track i; let i = $index`, an empty Angular `class=""`, and a Svelte file with `<svelte:options>` above or below the markup.
