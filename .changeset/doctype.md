---
'@braceml/core': minor
'@braceml/html': minor
'@braceml/convert': minor
'@braceml/language-server': minor
---

Add `doctype`: `doctype html` prints `<!DOCTYPE html>` in the html target, so a whole page can be written in BraceML. The svelte and react targets report it as an error. The HTML converter now writes `doctype html` instead of a quoted `'<!doctype html>'` string, and the language server completes and explains it.
