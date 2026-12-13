---
'@braceml/prettier-plugin': patch
---

A `.svelte` or `.astro` file's templates are found with core's `findTemplates`: a `</template>` in a text, an expression or a comment doesn't end a block, and a block inside an HTML comment, a `<script>` or a `<style>` is left as written. Prettier no longer empties a commented-out block.
