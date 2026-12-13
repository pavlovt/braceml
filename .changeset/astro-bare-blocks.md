---
'@braceml/astro': patch
---

astro: `await` and `svelte:element` as the only child of `if`, `each` or a snippet print as a bare expression, not in braces of their own, and `@render header()` renders a slot when `header` is a snippet of a component.
