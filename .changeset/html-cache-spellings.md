---
'@braceml/html': patch
---

html: `createRenderer` with `cache: true` keeps one compiled view per file, not one per spelling of its name on a case-insensitive file system.
