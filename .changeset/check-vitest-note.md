---
'@braceml/cli': patch
---
The first `braceml check` of a project that uses vitest says to add `.braceml-check` to `test.exclude`, since vitest runs the copied tests too.
