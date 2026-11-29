---
'@braceml/core': minor
'@braceml/svelte': minor
---

The svelte target self-closes elements without children inside `svg`, so `path d="M0 0"` prints `<path d="M0 0" />` instead of `<path d="M0 0"></path>`. Inside `foreignObject` the content is HTML, and empty elements keep their closing tag.
