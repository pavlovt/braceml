---
'@braceml/language-server': patch
---

In `.jsx` and `.tsx` files, diagnostics, completion, hover, definition, references, rename, symbols and folding map positions with the region's `fileOffset` and `sourceOffset`, so a backtick, `${` or backslash escaped earlier in the template no longer moves a position one character early. A cursor at the end of a template that holds escapes is inside it. `Region` extends core's `TemplateRegion`.
