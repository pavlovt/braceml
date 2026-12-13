---
'@braceml/core': patch
---

`switch   x {`, `{     ...props}` and a multi-line `{ @attach … }` are read correctly however much whitespace they hold. The parser's lookaheads no longer cut the text at a fixed length.
