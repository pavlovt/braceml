---
'@braceml/convert': patch
---

`braceml migrate` leaves a tree with type arguments on a tag, `<List<T>>`, as JSX instead of dropping them.
