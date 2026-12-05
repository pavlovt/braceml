---
'@braceml/core': minor
'@braceml/html': minor
'@braceml/react': minor
'@braceml/astro': minor
---

**Breaking:** text in `script` and `style` is printed as it is: `{expr}` there is no longer an expression. To put a value in, use `@html` or a data attribute.
