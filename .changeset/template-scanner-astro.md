---
'@braceml/astro': patch
---

An `.astro` file's templates are found with core's `findTemplates`: a `</template>` in a text, an expression or a comment doesn't end a block, and a block inside an HTML comment, a `<script>`, a `<style>` or the frontmatter is left as written. Behaviour change: a `<template lang="braceml">` that begins a line and has no `</template>` is now a BraceML error at the opening tag, where it used to reach Astro as markup.
