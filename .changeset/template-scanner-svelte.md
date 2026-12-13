---
'@braceml/svelte': patch
---

A `.svelte` file's templates are found with core's `findTemplates`: a `</template>` in an expression, a comment or an `@html` string doesn't end a block (in a text it doesn't either, but Svelte and Vue then reject the `</template>` in the page: write `&lt;/template>`), and a block inside an HTML comment, a `<script>` or a `<style>` is left as written. Behaviour change: a `<template lang="braceml">` that begins a line and has no `</template>` is now a BraceML error at the opening tag, where it used to reach Svelte as markup.
