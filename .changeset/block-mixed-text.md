---
'@braceml/core': minor
'@braceml/svelte': minor
'@braceml/vue': minor
'@braceml/angular': minor
'@braceml/html': minor
'@braceml/convert': patch
---
A block body whose children mix text with other nodes prints the whole body on one line, nested elements included, as the children of such an element are, so the page has exactly the spaces inside the quotes (the react target already did). Before, `if a { 'x' b 'y' }` showed `x y` in Svelte, Vue, Angular and server views, and `if a { 'x' div { b '1' i '2' } }` printed the `div` with a space before it in Svelte and the html target. `braceml migrate` converts a Svelte or Vue block with text right next to an element (`{#if a}<Icon />OK{/if}`, `{{ t }}<br>` in `<template v-for>`), keeps the spaces at the edge of a Vue or Angular block body in a line with text (`<template v-if="b"> · </template>` is `' · '`), and no longer takes a no-break space for whitespace.
