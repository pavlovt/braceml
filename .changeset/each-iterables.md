---
'@braceml/react': patch
'@braceml/astro': patch
'@braceml/vue': patch
---

`each` over a `Map`, a `Set` or another iterable works in the react and astro targets, which print `Array.from(xs, …)` instead of `xs.map(…)`. In the vue target, the `else` branch of an `each` over an iterable, an object or a number is no longer shown next to the items.
