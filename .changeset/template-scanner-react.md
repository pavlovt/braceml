---
'@braceml/react': patch
---

The Vite plugin and the Jest transform report a template error at its column in the file after an escaped backtick, `${` or backslash, where the column was one early for each.
