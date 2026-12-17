---
'@braceml/core': patch
---

core: a text with many `{` that never close, and an `md` text with many `*`, `_` or `~` openers that never close, are read in linear time. Each unclosed one read to the end of the text again, so 20,000 of them took five seconds.
