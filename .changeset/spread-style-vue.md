---
'@braceml/vue': patch
---

vue: with a spread, a `style` written after it and `style:` directives are printed after `v-bind`, so they win over the spread's style, as in Svelte.
