---
'@braceml/core': patch
---

A children block whose first line is a bare `...` is an error ("Expected an expression after '...'") instead of an element with no children, and children after the `...` are no longer read as a spread. `{...}` with nothing after the dots reports the same error.
