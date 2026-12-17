---
'@braceml/express': patch
---

express: render data can't choose the component directories. `settings` in the data is no longer read, so a visitor's object passed to `res.render` can't make the engine load components from another directory, and the renderer cache is keyed by those directories.
