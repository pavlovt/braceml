---
'@braceml/core': minor
'@braceml/html': minor
---

Add no whitespace next to inline text. An element whose children mix text with other nodes is printed on one line in the html and svelte targets and in html render functions, so `p { 'Hello, ' strong 'world' '.' }` prints `<p>Hello, <strong>world</strong>.</p>` with no space before the period. The react target already worked this way.
