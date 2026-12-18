---
'@braceml/convert': patch
---
`braceml migrate` keeps a Vue event whose name is not all lower case (`@pageChanged`, `@update:modelValue`) as Vue writes it. It no longer writes `onpageChanged={…}`, which compiles to a different prop than the `onPageChanged` listener, so those files convert now.
