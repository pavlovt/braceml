---
'@braceml/html': patch
---
With `strict`, a key of the data that starts with `$$`, or is named `arguments` or `eval`, is no longer read by the compiled code, so JSON data can't print unescaped markup or break a render. The compiled code no longer reads `Object`, `Error` or `console` by name, so a data key of that name can't replace them, and `@props Object` no longer crashes. `undefined`, `NaN` and `Infinity` can no longer be replaced by data, with or without `strict`. A `class` value that holds itself or is nested more than 1000 arrays deep is an error with the file and line, not a stack overflow; an array literal as deep as a template can hold (200) prints as before.
