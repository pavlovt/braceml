---
'@braceml/core': patch
'@braceml/html': patch
'@braceml/astro': patch
---

A comment that holds `-->` or `--!>` can't end early any more: it is printed as `--&gt;` and `--!&gt;`. Core exports `commentText` for the printers.
