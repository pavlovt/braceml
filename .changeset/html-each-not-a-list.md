---
'@braceml/html': minor
---

html: `each` over a value that is not a list (a number, a plain object, a boolean or a function) is an error with the template line and column. It printed the `else` part before.
