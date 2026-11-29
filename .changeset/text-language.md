---
'@braceml/core': minor
---

A language name before a text, with no space, tells editors how to highlight it: `pre > code js'''`, `html'<b>x</b>'`, `.help md'''`. The compiler drops the name and the formatter keeps it. Text nodes get `lang: 'html' | 'js' | 'md'`. `p js'x'` and `html'x'` without a space now mean a text; with a space they are still a boolean attribute and an `<html>` element.
