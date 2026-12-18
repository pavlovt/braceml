---
'@braceml/astro': minor
---

A `class` or `style` and a spread on an element are merged as in Svelte, not printed twice (Astro kept the first): the spread's own is taken out of it, and `class:` and `style:` directives are added to the result. A spread next to a directive must be a name or a member chain.
