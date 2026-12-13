---
'@braceml/react': patch
---

react: `svelte:element` maps events and attributes (`onclick`, `for`) and takes `@html` like an HTML element, `bind:this` next to `{@attach}` is evaluated once, and source maps and errors in a CRLF file point at the right columns.
