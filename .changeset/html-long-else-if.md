---
'@braceml/html': patch
---

html: `compileHtmlFunction` writes an `else if` chain or a `switch` as a labeled block of `if`s, so 1,500 or more branches no longer end in a `RangeError`.
