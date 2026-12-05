---
'@braceml/core': minor
---

Inline Markdown in `md` text: `**strong**`, `*em*`, `_em_`, code spans, `[text](url "title")` and `~~del~~` compile to elements in every target. `{expr}` stays an expression and braces in a code span are literal. A `md` text that contains `*`, `_`, a backtick or `[` now reads them as Markdown; escape a marker with a backslash to keep it. The formatter and the language server keep the text as written.
