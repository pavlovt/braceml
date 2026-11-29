---
'@braceml/core': minor
'@braceml/language-server': minor
---

The language server reports every syntax error in a template, not only the first. `parse(source, { errors })` collects errors in the given array instead of throwing the first one: after an error the parser skips the broken node, with its children when its line opens a block, and goes on at the next line, returning the nodes it could read. Target errors are still reported once the syntax is valid.
