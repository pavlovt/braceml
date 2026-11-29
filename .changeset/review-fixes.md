---
'@braceml/core': patch
'@braceml/html': patch
'@braceml/react': patch
'@braceml/astro': patch
'@braceml/cli': patch
'@braceml/language-server': patch
---

Fixes from a review of the whole repository:

- html render functions: names in the data are read from the data even when JavaScript has a global of that name, and may use letters outside ASCII. Text in `pre` and `textarea` that goes through a component's children or a snippet is no longer indented. A spread skips keys that aren't attribute names and `on*` handlers, and a later attribute replaces an earlier one with the same name, as in Svelte. `@render` must call a snippet or function.
- react and astro: `each … else` reads its collection once, and a `null` collection is empty. A static `style` is split only between declarations, so `url(data:…;base64,…)` is kept.
- svelte: quotes in a quoted attribute value are escaped only outside its `{…}` expressions.
- core: triple-quoted text in a file with Windows line endings doesn't keep a `\r` at the end of each line.
- language-server: `doctype html` is allowed in a `.braceml` file. A JSX template is parsed once to check it.
- cli: `braceml check` skips `build`, `dist` and `node_modules` only at the project root, reads a `tsconfig.json` with comments and trailing commas, and doesn't read or compile files again whose copy is up to date.
