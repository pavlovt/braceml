---
'@braceml/core': minor
---
Four inputs that parsed, mostly into the wrong output, are errors: a text closed by `'` or `"` with a letter or digit right after the quote (`p 'It's fine'`, and `p { 'Hello'em 'x' }`: put a space between a text and the element after it), `each item in items` and `each item of items`, a comma between attributes in a group (`a(href="/", title="x")`, `a(href=/, title=x)`), and `input (` with the group on the next lines.
