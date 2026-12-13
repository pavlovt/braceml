---
'@braceml/react': minor
---

The react printer maps an expression to where the parser read it, so a source map puts `value={value}`, `href="/users/{users}"`, `@html html`, an `else if` test, a `then` value and a `switch` case at their own columns. `JsxPrinter`'s protected `within`, `cursor` and `marked` take a span (`Loc`) instead of a node.
