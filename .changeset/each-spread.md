---
'@braceml/react': patch
'@braceml/convert': patch
---

`each` compiles to `[...(xs ?? [])].map(…)` in React, not `Array.from(xs ?? [], …)`. It still loops over every iterable, and TypeScript types the items of a union of arrays or an `any`, so `braceml check` no longer reports `unknown` for them. An array-like that isn't iterable has to be written `each { length: n }` or `each Array.from(x)`. `braceml migrate` reads the new form as the `.map` it came from.
