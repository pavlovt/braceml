---
'@braceml/html': patch
---

html: a component with no source, named like a global of JavaScript (`Date`, `String`), is "not defined" instead of calling that global; data and the renderer's `globals` still provide components.
