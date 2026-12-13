---
'@braceml/html': patch
'@braceml/express': patch
---

html, express: a template reads only own properties of its data, globals and spread objects, so `{constructor}` and inherited keys print nothing; a view reached through a link out of the views directory is refused; the Express engine finds components in the views directory when `views` is not set.
