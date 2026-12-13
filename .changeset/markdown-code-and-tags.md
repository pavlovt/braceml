---
'@braceml/core': patch
'@braceml/markdown': patch
---

core, markdown: in an `md` text a code span or a code block is read before `{expr}`, so `` `{` `` and `` `}` `` in two spans no longer pair up; the inline reader leaves HTML tags and their attributes alone; `&` in an interpolated link stays as written for the targets; and `${x}` in the code of an `md` backtick text is no longer an error.
