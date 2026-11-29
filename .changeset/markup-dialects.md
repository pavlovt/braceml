---
'@braceml/core': minor
---

The markup printer takes a `MarkupDialect`: `printMarkup(ast, { target })` accepts `'html'`, `'svelte'` or a dialect object, which decides how blocks, text and attributes are printed. html and svelte output is unchanged. Also exported: `splitInterpolation()`, which splits text into literal and `{expr}` parts while skipping strings and template literals inside expressions, `splitList()` for argument lists, and `escapeAttr()` and `quoteAttr()`.
