---
'@braceml/html': minor
'@braceml/cli': minor
---

Add render functions to the html target. `compileHtmlFunction(source)` returns `(data) => html`, and `compileHtmlModule(source)` returns it as a standalone ES module (`braceml page.braceml --module` in the CLI). Blocks, snippets, `@const`, `@html`, `await` and `{expressions}` work, with names read from the data and output HTML-escaped. Upper-case tags call components passed in the data.
