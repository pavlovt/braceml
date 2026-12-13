---
'@braceml/core': patch
---

core: inside `'''…'''` and `"""…"""` only the delimiter's own quote and `\\` are unescaped, so `\"` in `js'''…'''` keeps its backslash.
