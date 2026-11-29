---
'@braceml/core': minor
'@braceml/angular': patch
---

Quotes inside a `{…}` in text or a quoted attribute value no longer end the string: `p '{ok ? 'yes' : 'no'}'`. `Tabs.Root` is a member component instead of `Tabs` with the class `Root`. The svelte target prints `class={expr}` as written instead of escaping its `"` to `&quot;`, which also lets Svelte apply object and array classes.
