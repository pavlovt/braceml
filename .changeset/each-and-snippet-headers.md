---
'@braceml/core': minor
'@braceml/react': minor
'@braceml/vue': minor
'@braceml/angular': minor
---

Object patterns in `each` (`each items as { id, name } (id)`), `each` over an array-like in braces (`each { length: 3 }, i`) and generic snippets (`snippet row<T>(item: T)`). The react target prints `Array.from` for an `each` without `as` and `<T,>` for a generic snippet.
