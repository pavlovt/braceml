---
'@braceml/cli': patch
---
`braceml copy-jsx` leaves a symlink out of the copy, so the marker `.gitignore` and the compiled templates can't be written through one to a file outside `-o`, and `braceml check --watch` no longer copies a link to a folder outside the project (or to the project itself) into `.braceml-check/`. `braceml page.braceml -t toString` says "Unknown target" instead of printing `[object Object]`.
