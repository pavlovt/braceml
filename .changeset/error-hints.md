---
'@braceml/core': patch
'@braceml/html': patch
'@braceml/react': patch
---
Parser and printer errors name the BraceML fix for what other languages write: `<div>` and `<!-- -->` (no angle-bracket tags, a comment is `/* */`), Svelte blocks (`{#if x}`, `{:else}`, `{@render f()}`), `for`, `elif` and `render` as a tag, `img {src}` and other void elements, `p 'a' + b`, `p= name`, and text on the line of a void element (`input ' Name'`: put it on its own line). `voidChildrenError` is new in core.
