---
'@braceml/core': patch
'@braceml/language-server': patch
---

An unterminated `/*` or a dangling `/-` is recorded as an error while the parser recovers, so the editor shows it and keeps checking the rest of the file instead of failing.
