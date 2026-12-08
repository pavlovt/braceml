---
'@braceml/markdown': minor
'@braceml/core': minor
'@braceml/html': minor
'@braceml/svelte': minor
'@braceml/react': minor
'@braceml/vue': minor
'@braceml/angular': minor
'@braceml/astro': minor
'@braceml/eleventy': minor
'@braceml/express': minor
'@braceml/cli': minor
---

Full Markdown in `md` texts with the new `@braceml/markdown` package: pass `markdown: markdown()` to a compiler,
preprocessor or Vite plugin, or `--markdown` to the CLI. Multi-line `md'''` and `` md` `` texts become headings,
lists, tables and code blocks at compile time. The react target now keeps the line breaks of text with entities
inside `pre`, and a line starting with a code fence no longer ends an `` md` `` text.
