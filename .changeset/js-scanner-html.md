---
'@braceml/html': patch
---

`{expr}` in a text or a quoted value is split with the parser's scanner, so `{/}/.test(s)}` and `{a /* } */}` are no longer cut at the inner `}`.
