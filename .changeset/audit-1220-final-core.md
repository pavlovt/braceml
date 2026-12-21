---
'@braceml/core': minor
'@braceml/markdown': minor
---
Audit 12-20 final: an expression as an attribute name in raw HTML of a Markdown text (`<a {x}>`) is an error, as `<{x}` is, where it printed an attribute `braceml0braceml=""`; the closing-tag check of `script` and `style` skips the end of a branch of an `if`, `switch` or `key` that is the last thing in the element, which is followed by the element's own end; `positionAt` clamps an offset past the end of the text to the end, with its column.
