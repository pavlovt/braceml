---
'@braceml/html': patch
---

html: `@props` names and `children` are read from own properties only; a missing view under a views directory that is a link says "View not found"; a view named `..x` is no longer refused as outside the views directory.
