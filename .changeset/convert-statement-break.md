---
'@braceml/convert': patch
---
`braceml migrate` no longer joins a multi-line arrow function or event handler whose line breaks separate statements (`a = 1` and `b = true` on two lines) into one line that does not parse. The file is left as it is and listed, and the check that compares the Vue templates sees such a break.
