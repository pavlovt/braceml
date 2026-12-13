---
'@braceml/html': patch
---

A render function is no longer async because `await` appears in a string, a comment or a property name.
