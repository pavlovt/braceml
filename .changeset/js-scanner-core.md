---
'@braceml/core': patch
---

A regex literal in an expression, such as `{/'/.test(s)}` or `...a.b(/[)]/)`, no longer has its quote or bracket read as code, and an unterminated string is reported at its quote.
