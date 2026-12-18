---
'@braceml/core': minor
'@braceml/convert': minor
---
`@const x = $derived(…)` prints Svelte 5.56's `{const x = …}` declaration tag on the svelte target, other targets report the rune as an error, and `braceml migrate` converts `{const x = $derived(…)}`.
