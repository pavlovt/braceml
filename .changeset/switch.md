---
'@braceml/core': minor
'@braceml/html': minor
'@braceml/react': minor
'@braceml/language-server': minor
---

Add `switch`: `switch status { case 'a', 'b' { } default { } }` renders the first case whose value equals the subject. The svelte target prints an `{#if}` chain, the react target a conditional expression, and html render functions support it too. `switch {` and `switch(` … `)` are still SVG's `<switch>` element. The language server completes and explains `switch`, `case` and `default`.
