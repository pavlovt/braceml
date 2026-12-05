---
'@braceml/language-server': patch
---

Comments inside an {expression} are skipped when finding the cursor's context, so an apostrophe in one no longer reads as an unterminated string.
