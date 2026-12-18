---
'@braceml/convert': patch
---
The check of `braceml migrate` for Vue files ignores the place of `class` and `style` next to a `v-bind` object, since Vue merges them. Any other attribute moved across the object still differs.
