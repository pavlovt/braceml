---
'@braceml/express': patch
---

express: the engine returned by `braceml()` takes `options: object`, so it type-checks as an argument of `app.engine()`.
