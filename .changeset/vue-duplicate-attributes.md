---
'@braceml/vue': patch
---

vue: Vue's own `:style` or `:class` joins the binding BraceML prints for `style:`, `class:`, `class` and `style`, and two or more spreads print one `v-bind="{ ...a, ...b }"`, so an element no longer gets a duplicate attribute.
