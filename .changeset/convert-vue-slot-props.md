---
'@braceml/convert': patch
---
The check of `braceml migrate` for Vue files treats `#trigger="{toggle, open}"` and `{ toggle, open }` (and the same in `v-bind` on a `<slot>`) as the same slot props, so those files convert.
