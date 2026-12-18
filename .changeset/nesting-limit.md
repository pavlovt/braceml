---
'@braceml/core': minor
'@braceml/language-server': minor
---

core, language-server: elements and blocks nested deeper than 200 levels are a BraceML error, "Nesting is deeper than 200 levels", at the node that goes past the limit. A few thousand levels overflowed the stack: `parse`, `format` and every target threw a RangeError, and the language server's diagnostics threw instead of reporting it.
