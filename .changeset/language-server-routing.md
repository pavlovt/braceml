---
'@braceml/language-server': patch
'@braceml/core': patch
---

The language server checks `x.component.braceml` against the angular target and a file that starts with `@props` against the html rules, reads `List<User>`, `Tabs.Root`, a multi-line `@preview`, `/-` and backtick blocks as the parser does, completes imports by their local name without `type` imports, logs a failing formatter instead of failing the request, and keeps its initialization options when the settings change. `@braceml/core` exports `typeArgumentsEnd`.
