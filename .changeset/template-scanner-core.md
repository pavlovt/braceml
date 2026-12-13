---
'@braceml/core': minor
---

`findTemplates` ends a `<template lang="braceml">` block at the first `</template>` where a node could start, so one in an expression, a comment or an `@html` string no longer cuts it short (nor one in a text, but Svelte and Vue reject the `</template>` the compiled page then holds: write `&lt;/template>`), skips blocks inside HTML comments, `<script>`, `<style>` and an Astro frontmatter, takes `{ lang, strict, filename }` (strict throws for a block that begins a line and has no `</template>`; an opening tag in the middle of a line is text), and gives each region its whole block's `open`/`close`, the tag's other `attributes` and `fileOffset`/`sourceOffset`. In a `.jsx` or `.tsx` file the maps count the escapes of a backtick, `${` and a backslash, and `formatTemplates` reports an error at its column in the file.
