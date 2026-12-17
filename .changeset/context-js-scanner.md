---
'@braceml/language-server': patch
---

Completion inside `{…}` reads a regex literal and a template literal inside a template literal's `${…}` as JavaScript, so a `}` in them no longer ends the expression.
