---
'@braceml/core': patch
---
`format()` no longer throws on an inline backtick text that holds a line break (it is printed as written), no longer drops a comment in a one-line attribute group (the element keeps its `tag(` … `)` form), and no longer wraps a long head into a group when an unquoted attribute ends in a comma, which a group can't read. The check that the output has the same tree as the input now includes the comments of attribute groups.
