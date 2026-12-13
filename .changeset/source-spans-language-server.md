---
'@braceml/language-server': patch
---

References and rename read the spans the parser records instead of searching the source: a name used as an `each` collection or `await` promise that the same header declares is found, so is `{@attach x}`, and `{x}` inside `script` and `style` text is no longer counted.

Errors that know where their code ends (a filter, `@props`, a repeated attribute) are underlined in full.
