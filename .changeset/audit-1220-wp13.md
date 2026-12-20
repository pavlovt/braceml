---
'@braceml/convert': patch
---
`braceml migrate` for React keeps what a program does: `Array.from(rows, fn)` becomes `each Array.from(rows)`, since `each rows` spreads its value and throws for an array-like such as `{ length: n }`, and `sameReactCode` no longer calls the two the same; an alias for `animated.div` or `_Card` is not used where a parameter or a local of that name hides the import or the function; `<Icons._Arrow />` keeps its property and `<_UI.button />` is read as a member of the import `_UI`; `import { type Fragment, useState }` is no longer cut.
