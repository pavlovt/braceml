---
'@braceml/vue': patch
---

The output of `each … else` type-checks: `vue-tsc` and `braceml check` no longer report "Property 'size' does not exist" for an array, or `length` for a Set or a Map.
