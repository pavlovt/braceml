---
'@braceml/core': patch
---

The svelte target prints a `class:` directive whose name Svelte rejects (`class:w-1/2={x}`, a name with `/`, a quote or `=`) as an object in a `class={[…]}` array, merged with the selector classes and the `class` value. Svelte answered `Expected token >` to the directive.
