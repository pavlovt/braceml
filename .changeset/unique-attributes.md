---
'@braceml/core': minor
'@braceml/language-server': minor
---

An attribute name may appear only once on an element, as in XML. A repeat is an error at its second occurrence in every target, and the language server marks it. `#id` counts as an `id` attribute, selector classes still merge with one `class` attribute, and `on:` and `use:` directives may repeat because Svelte runs each one. Spreads and attachments are not counted.
