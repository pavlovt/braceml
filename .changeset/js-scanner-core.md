---
'@braceml/core': patch
---

A regex literal in an expression, such as `{/'/.test(s)}` or `...a.b(/[)]/)`, no longer has its quote or bracket read as code, and an unterminated string is reported at its quote. The braces of a quoted text are found the same way, so a template literal or a regex literal in `'{…}'` no longer ends it early. `{/}/.test(s)}` and `{a /* } */}` in a text or a quoted value are no longer cut at the inner `}`. A block header reads regex literals and comments, and a `{` inside a `//` comment of a header no longer swallows the blocks after it. A special tag or `doctype` followed by a `//` comment ends before it, so the apostrophe in the comment no longer throws and the comment no longer reaches the output. `@preview { re: /}/ }` reads the regex literal as well. An `each` header with a quote or bracket in its key (`(item['a)'])`), a comma inside a string, or `as` inside a comment is split correctly.
