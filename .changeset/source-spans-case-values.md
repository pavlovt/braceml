---
'@braceml/core': patch
---

A `switch` case records the span of each of its values (`testLocs`), so a source map puts `a` in `case x.a, a` at its own column.
