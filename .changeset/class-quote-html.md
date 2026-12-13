---
'@braceml/core': patch
'@braceml/html': patch
---

html: a double quote inside the `{…}` of a quoted `class` value is escaped as `&quot;`, so it no longer ends the attribute.
