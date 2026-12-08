---
'@braceml/react': patch
'@braceml/convert': patch
---

Each text is one child of its element, so react-i18next's `Trans` numbers the children as written. `braceml
migrate` keeps the children of an element as they were.
