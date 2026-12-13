---
'@braceml/language-server': patch
---

A block that holds a comment or a multi-line text with an apostrophe, such as `// don't`, is folded again. Its closing `}` is found from the end of its last child. References and rename read template literal holes, comments and regex literals with the parser's scanner: a name in a `${…}` hole is found, and one in a comment is not. The brackets and commas of a snippet signature or `@const` are read the same way, so a comma in a comment of a parameter list no longer declares a name.
