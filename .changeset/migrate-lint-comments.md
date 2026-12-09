---
'@braceml/convert': patch
---

`braceml migrate` converts a tree with an `eslint-disable`, `oxlint-disable`, `biome-ignore` or `prettier-ignore` comment. A linter or a formatter doesn't read a template. The comment stays as a `//` line where the template has a place for it, and is dropped where it has none. `@ts-expect-error` and `@ts-ignore` keep a tree as JSX as before, since they change the type check.
