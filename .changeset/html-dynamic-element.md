---
'@braceml/html': minor
---

`svelte:element this={tag}` renders in the server renderer. The tag name is read from the data and checked when the page renders (letters, digits and hyphens), and a void element gets no closing tag.
