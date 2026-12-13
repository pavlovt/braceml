---
'@braceml/core': patch
---

core: collecting errors with `parse(source, { errors })` no longer slows down with the number of errors times the length of the file. A `BraceMLError`'s line, column and code frame come from an index of the source's lines, built once for all the errors of a parse.
