---
'@braceml/cli': patch
---

`braceml check` blanks a broken template in the copy of a `.svelte` or `.vue` file with core's `findTemplates`, so a `</template>` in a comment or text of the block no longer leaves the rest of it in the script that is checked.
