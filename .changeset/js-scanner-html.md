---
'@braceml/html': patch
---

`{expr}` in a text or a quoted value is split with the parser's scanner, so `{/}/.test(s)}` and `{a /* } */}` are no longer cut at the inner `}`. The names a template reads are found with the same scanner, so a regex literal with a quote, as in `title={/'/.test(who)}`, no longer hides the names after it ("who is not defined").
