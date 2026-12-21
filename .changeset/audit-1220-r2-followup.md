---
'@braceml/core': patch
'@braceml/astro': patch
'@braceml/react': patch
'@braceml/language-server': patch
'@braceml/cli': patch
---
Audit 12-20 R2 follow-up: core finds a `braceml` template after an apostrophe or a lone backtick in JSX text on the same line, and `positionAt` clamps a negative offset to column 1; astro merges the `class:` directives of a component with the class of its spread; the React Jest transform composes the source map of the transformer after it with BraceML's; the language server renames a shorthand key of a `@const` pattern as `{ a: b }`; `@braceml/markdown` is an optional peer dependency of the CLI.
