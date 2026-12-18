---
'@braceml/vue': patch
---

vue: a `v-*` attribute (`v-if`, `v-show`, `v-model`, `v-html`, `v-pre`) between two spreads is printed next to the `v-bind` object, not inside it, where Vue dropped it.
