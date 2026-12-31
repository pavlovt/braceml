---
"@braceml/astro": patch
---

`compileAstro` can be imported in a browser without a bundler that removes unused code: the integration loads its Vite plugin, which needs `node:path`, when Astro sets it up, not when `@braceml/astro` is imported.
