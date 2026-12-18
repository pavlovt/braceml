---
'@braceml/express': minor
---

express: render data can't choose the component directories. `settings` in the data is never read: the directories come from Express's View, so a visitor's object passed to `res.render` can't make the engine load components from another directory, and the renderer cache is keyed by those directories. A direct call of the engine, or a wrapper that doesn't keep `this`, no longer reads `settings: { views }`; pass `components` to `braceml()`.
