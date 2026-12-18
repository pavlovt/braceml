---
'@braceml/convert': patch
---
`braceml migrate` converts an Angular `@if ({ a: x | async }; as v)` (the object literal is written in parentheses) and a `@for` header with `let last = $last`, `$first`, `$even`, `$odd` or `$count` (an `@const` line first in the loop). The round-trip check treats these two spellings as the same template, and nothing else.
