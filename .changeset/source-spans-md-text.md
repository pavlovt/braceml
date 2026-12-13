---
'@braceml/core': patch
'@braceml/markdown': patch
---

The nodes made from `md` text carry the spans of their `{…}` expressions, so a source map puts each expression at its own column.
