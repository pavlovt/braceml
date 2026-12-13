---
'@braceml/react': patch
---

A quoted attribute value with a template literal in its expression, such as `href="/u/{ok ? '}' : `x`}"`, no longer prints invalid JSX, and an unclosed brace, `href="a {b"`, stays text. The value is split with the parser's scanner.
