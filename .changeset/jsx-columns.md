---
'@braceml/core': minor
'@braceml/react': patch
'@braceml/astro': patch
---

Source maps of the react and astro targets point at the column of each expression, and the react plugin no longer shifts positions after an escaped backtick. `@braceml/core` exports `markCopy`.
