---
'@braceml/core': minor
'@braceml/language-server': minor
---

Backtick text: `` `…` `` is a third quote form that needs no escape for either other quote, and a backtick at the end of a line opens a multi-line text like `'''`. `${x}` is an error that suggests `{x}`. The formatter reads a JSX template without its backtick escapes and writes them back.
