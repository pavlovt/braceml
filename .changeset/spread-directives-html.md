---
'@braceml/html': patch
---

html: in render functions, a `class` written after a spread wins over the spread's even with selector classes, `class:` and `style:` directives are added to a spread's `class` and `style`, as in Svelte, and a component's `class` is passed where it is written, so a later spread replaces it.
